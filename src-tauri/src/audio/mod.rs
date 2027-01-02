use std::fs::{self, File};
use std::io::{BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicU32, AtomicU64, Ordering};
use std::thread;

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SizedSample, StreamConfig};
use crossbeam_channel::{Receiver, Sender, unbounded};
use rustysynth::{SoundFont, Synthesizer, SynthesizerSettings};
use serde::{Deserialize, Serialize};

use crate::error::{AppError, AppResult};

const TICKS_PER_QUARTER: f64 = 960.0;
const MAX_RENDER_CHUNK: usize = 512;
const DEFAULT_WAV_SAMPLE_RATE: u32 = 44_100;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlaybackStatus {
    Stopped,
    Playing,
    Paused,
}

impl PlaybackStatus {
    fn to_u8(self) -> u8 {
        match self {
            Self::Stopped => 0,
            Self::Playing => 1,
            Self::Paused => 2,
        }
    }

    fn from_u8(val: u8) -> Self {
        match val {
            1 => Self::Playing,
            2 => Self::Paused,
            _ => Self::Stopped,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioLoopRangePayload {
    pub start_tick: u64,
    pub end_tick: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrackPayload {
    pub part_id: String,
    pub channel: i32,
    pub midi_program: i32,
    pub volume: f32,
    pub pan: f32,
    pub muted: bool,
    pub solo: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioNotePayload {
    pub channel: i32,
    pub midi_note: i32,
    pub velocity: i32,
    pub start_tick: u64,
    pub end_tick: u64,
    pub part_id: String,
    pub item_id: String,
    pub measure_index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeasureSpanPayload {
    pub measure_index: usize,
    pub start_tick: u64,
    pub end_tick: u64,
    pub beats: u32,
    pub beat_type: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompiledTimelinePayload {
    pub tempo: f64,
    pub total_ticks: u64,
    pub tracks: Vec<AudioTrackPayload>,
    pub notes: Vec<AudioNotePayload>,
    pub measures: Vec<MeasureSpanPayload>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioTrackMixPayload {
    pub volume: f32,
    pub pan: f32,
    pub muted: bool,
    pub solo: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioEngineStateDto {
    pub status: PlaybackStatus,
    pub current_tick: u64,
    pub total_ticks: u64,
    pub tempo: f64,
    pub master_volume: f32,
    pub metronome_enabled: bool,
    pub sound_font_name: Option<String>,
    pub loop_range: Option<AudioLoopRangePayload>,
}

// --- Synthetiseur polyphonique de secours (0 allocation, utilise si aucun .sf2 n'est charge) ---
#[derive(Clone, Copy)]
struct BuiltinVoice {
    active: bool,
    channel: i32,
    midi_note: i32,
    phase: f32,
    phase_inc: f32,
    gain: f32,
    env: f32,
    releasing: bool,
}

impl Default for BuiltinVoice {
    fn default() -> Self {
        Self {
            active: false,
            channel: 0,
            midi_note: 60,
            phase: 0.0,
            phase_inc: 0.0,
            gain: 0.0,
            env: 0.0,
            releasing: false,
        }
    }
}

struct BuiltinSoftSynth {
    sample_rate: f32,
    voices: Vec<BuiltinVoice>,
    channel_volumes: [f32; 16],
    master_volume: f32,
}

impl BuiltinSoftSynth {
    fn new(sample_rate: u32) -> Self {
        Self {
            sample_rate: sample_rate as f32,
            voices: vec![BuiltinVoice::default(); 48],
            channel_volumes: [0.85; 16],
            master_volume: 0.85,
        }
    }

    fn note_on(&mut self, channel: i32, midi_note: i32, velocity: i32) {
        let freq = 440.0_f32 * 2.0_f32.powf((midi_note as f32 - 69.0) / 12.0);
        let phase_inc = freq / self.sample_rate;
        let vel_gain = (velocity.clamp(1, 127) as f32) / 127.0;

        let slot_idx = self
            .voices
            .iter()
            .position(|v| !v.active)
            .unwrap_or_else(|| {
                self.voices
                    .iter()
                    .enumerate()
                    .min_by(|(_, a), (_, b)| a.env.total_cmp(&b.env))
                    .map_or(0, |(idx, _)| idx)
            });

        if let Some(voice) = self.voices.get_mut(slot_idx) {
            *voice = BuiltinVoice {
                active: true,
                channel,
                midi_note,
                phase: 0.0,
                phase_inc,
                gain: vel_gain * 0.22,
                env: 0.02,
                releasing: false,
            };
        }
    }

    fn note_off(&mut self, channel: i32, midi_note: i32) {
        for voice in &mut self.voices {
            if voice.active && voice.channel == channel && voice.midi_note == midi_note {
                voice.releasing = true;
            }
        }
    }

    fn note_off_all(&mut self) {
        for voice in &mut self.voices {
            voice.active = false;
            voice.env = 0.0;
        }
    }

    fn set_channel_volume(&mut self, channel: i32, volume_0_to_1: f32) {
        if let Ok(idx) = usize::try_from(channel)
            && let Some(slot) = self.channel_volumes.get_mut(idx)
        {
            *slot = volume_0_to_1.clamp(0.0, 1.0);
        }
    }

    fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        left.fill(0.0);
        right.fill(0.0);

        let frames = left.len().min(right.len());
        let attack_step = 1.0 / (self.sample_rate * 0.012);
        let release_factor = (-1.0 / (self.sample_rate * 0.14)).exp();

        for voice in &mut self.voices {
            if !voice.active {
                continue;
            }

            let ch_vol = usize::try_from(voice.channel)
                .ok()
                .and_then(|idx| self.channel_volumes.get(idx).copied())
                .unwrap_or(0.85);

            for i in 0..frames {
                if voice.releasing {
                    voice.env *= release_factor;
                    if voice.env < 0.0005 {
                        voice.active = false;
                        break;
                    }
                } else if voice.env < 1.0 {
                    voice.env = (voice.env + attack_step).min(1.0);
                }

                let p = voice.phase * std::f32::consts::TAU;
                let wave = (p.sin() * 0.78) + ((p * 2.0).sin() * 0.18) + ((p * 3.0).sin() * 0.04);
                let sample = wave * voice.gain * voice.env * ch_vol * self.master_volume;

                if let Some(l) = left.get_mut(i) {
                    *l += sample;
                }
                if let Some(r) = right.get_mut(i) {
                    *r += sample;
                }

                voice.phase += voice.phase_inc;
                if voice.phase >= 1.0 {
                    voice.phase -= 1.0;
                }
            }
        }
    }
}

enum SynthBackend {
    Rusty(Box<Synthesizer>),
    Builtin(BuiltinSoftSynth),
}

impl SynthBackend {
    fn new(sample_rate: u32, sound_font: Option<&Arc<SoundFont>>) -> AppResult<Self> {
        if let Some(sf) = sound_font {
            let rate_i32 = i32::try_from(sample_rate)
                .map_err(|_| AppError::Audio("Invalid sample rate".into()))?;
            let settings = SynthesizerSettings::new(rate_i32);
            let synth = Synthesizer::new(sf, &settings)
                .map_err(|e| AppError::Audio(format!("Failed to initialize synthesizer: {e}")))?;
            Ok(Self::Rusty(Box::new(synth)))
        } else {
            Ok(Self::Builtin(BuiltinSoftSynth::new(sample_rate)))
        }
    }

    fn note_on(&mut self, channel: i32, key: i32, velocity: i32) {
        match self {
            Self::Rusty(s) => s.note_on(channel, key, velocity),
            Self::Builtin(s) => s.note_on(channel, key, velocity),
        }
    }

    fn note_off(&mut self, channel: i32, key: i32) {
        match self {
            Self::Rusty(s) => s.note_off(channel, key),
            Self::Builtin(s) => s.note_off(channel, key),
        }
    }

    fn note_off_all(&mut self) {
        match self {
            Self::Rusty(s) => s.note_off_all(false),
            Self::Builtin(s) => s.note_off_all(),
        }
    }

    fn set_program(&mut self, channel: i32, program: i32) {
        if let Self::Rusty(s) = self {
            s.process_midi_message(channel, 0xC0, program.clamp(0, 127), 0);
        }
    }

    fn set_channel_mix(&mut self, channel: i32, gain: f32, pan: f32) {
        match self {
            Self::Rusty(s) => {
                let vol_cc = ((gain.clamp(0.0, 1.0)) * 127.0).round() as i32;
                let pan_cc = (((pan.clamp(-1.0, 1.0) + 1.0) * 0.5) * 127.0).round() as i32;
                s.process_midi_message(channel, 0xB0, 7, vol_cc);
                s.process_midi_message(channel, 0xB0, 10, pan_cc);
            }
            Self::Builtin(s) => s.set_channel_volume(channel, gain),
        }
    }

    fn set_master_volume(&mut self, volume: f32) {
        match self {
            Self::Rusty(s) => s.set_master_volume(volume.clamp(0.0, 1.5)),
            Self::Builtin(s) => s.master_volume = volume.clamp(0.0, 1.5),
        }
    }

    fn render(&mut self, left: &mut [f32], right: &mut [f32]) {
        match self {
            Self::Rusty(s) => s.render(left, right),
            Self::Builtin(s) => s.render(left, right),
        }
    }
}

// --- Sequenceur temps reel sans allocation dans la boucle audio ---
#[derive(Clone, Copy)]
struct NoteOffEntry {
    channel: i32,
    midi_note: i32,
    end_tick: u64,
}

struct SequencerEngine {
    timeline: CompiledTimelinePayload,
    synth: SynthBackend,
    sample_rate: u32,
    status: PlaybackStatus,
    current_tick_f: f64,
    tempo_bpm: f64,
    master_volume: f32,
    metronome_enabled: bool,
    loop_range: Option<AudioLoopRangePayload>,
    next_note_idx: usize,
    active_notes: Vec<NoteOffEntry>,
    last_metronome_beat: Option<u64>,
}

impl SequencerEngine {
    fn new(sample_rate: u32, sound_font: Option<&Arc<SoundFont>>) -> AppResult<Self> {
        let synth = SynthBackend::new(sample_rate, sound_font)?;
        Ok(Self {
            timeline: CompiledTimelinePayload {
                tempo: 100.0,
                total_ticks: 0,
                tracks: Vec::new(),
                notes: Vec::new(),
                measures: Vec::new(),
            },
            synth,
            sample_rate,
            status: PlaybackStatus::Stopped,
            current_tick_f: 0.0,
            tempo_bpm: 100.0,
            master_volume: 0.85,
            metronome_enabled: false,
            loop_range: None,
            next_note_idx: 0,
            active_notes: Vec::with_capacity(64),
            last_metronome_beat: None,
        })
    }

    fn apply_track_mixes(&mut self) {
        let any_solo = self.timeline.tracks.iter().any(|t| t.solo);
        for track in &self.timeline.tracks {
            let effective_gain = if track.muted || (any_solo && !track.solo) {
                0.0
            } else {
                track.volume
            };
            self.synth.set_program(track.channel, track.midi_program);
            self.synth
                .set_channel_mix(track.channel, effective_gain, track.pan);
        }
        self.synth.set_channel_mix(9, 0.75, 0.0);
    }

    fn load_timeline(&mut self, timeline: CompiledTimelinePayload) {
        self.synth.note_off_all();
        self.active_notes.clear();
        self.tempo_bpm = timeline.tempo.clamp(20.0, 300.0);
        self.timeline = timeline;
        self.seek_tick(0);
        self.apply_track_mixes();
    }

    fn set_sound_font(&mut self, sound_font: Option<&Arc<SoundFont>>) -> AppResult<()> {
        self.synth.note_off_all();
        self.active_notes.clear();
        self.synth = SynthBackend::new(self.sample_rate, sound_font)?;
        self.synth.set_master_volume(self.master_volume);
        self.apply_track_mixes();
        Ok(())
    }

    fn seek_tick(&mut self, tick: u64) {
        self.synth.note_off_all();
        self.active_notes.clear();
        let clamped = tick.min(self.timeline.total_ticks);
        self.current_tick_f = clamped as f64;
        self.next_note_idx = self
            .timeline
            .notes
            .partition_point(|n| n.start_tick < clamped);
        self.last_metronome_beat = None;
    }

    fn update_track_mix(&mut self, part_id: &str, mix: AudioTrackMixPayload) {
        if let Some(track) = self
            .timeline
            .tracks
            .iter_mut()
            .find(|t| t.part_id == part_id)
        {
            track.volume = mix.volume.clamp(0.0, 1.0);
            track.pan = mix.pan.clamp(-1.0, 1.0);
            track.muted = mix.muted;
            track.solo = mix.solo;
        }
        self.apply_track_mixes();
    }

    fn step_frames(&mut self, frames: usize, left_scratch: &mut [f32], right_scratch: &mut [f32]) {
        let len = frames.min(left_scratch.len()).min(right_scratch.len());
        let l = &mut left_scratch[..len];
        let r = &mut right_scratch[..len];

        if self.status != PlaybackStatus::Playing {
            self.synth.render(l, r);
            return;
        }

        let ticks_per_sample =
            (self.tempo_bpm / 60.0) * TICKS_PER_QUARTER / (self.sample_rate as f64);
        let prev_tick = self.current_tick_f as u64;
        let next_tick_f = self.current_tick_f + (ticks_per_sample * (len as f64));
        let mut cur_tick = next_tick_f as u64;

        if let Some(ref loop_r) = self.loop_range
            && loop_r.end_tick > loop_r.start_tick
            && cur_tick >= loop_r.end_tick
        {
            self.seek_tick(loop_r.start_tick);
            self.synth.render(l, r);
            return;
        }

        let mut idx = 0;
        while idx < self.active_notes.len() {
            if let Some(entry) = self.active_notes.get(idx).copied()
                && entry.end_tick <= cur_tick
            {
                self.synth.note_off(entry.channel, entry.midi_note);
                self.active_notes.swap_remove(idx);
                continue;
            }
            idx += 1;
        }

        while let Some(note) = self.timeline.notes.get(self.next_note_idx) {
            if note.start_tick > cur_tick {
                break;
            }
            if note.end_tick > cur_tick {
                self.synth
                    .note_on(note.channel, note.midi_note, note.velocity);
                self.active_notes.push(NoteOffEntry {
                    channel: note.channel,
                    midi_note: note.midi_note,
                    end_tick: note.end_tick,
                });
            }
            self.next_note_idx += 1;
        }

        if self.metronome_enabled && self.timeline.total_ticks > 0 {
            let beat_idx = cur_tick / (TICKS_PER_QUARTER as u64);
            if self.last_metronome_beat != Some(beat_idx) && cur_tick >= prev_tick {
                self.last_metronome_beat = Some(beat_idx);
                let is_downbeat = self
                    .timeline
                    .measures
                    .iter()
                    .any(|m| cur_tick >= m.start_tick && cur_tick - m.start_tick < 240);
                let click_note = if is_downbeat { 76 } else { 77 };
                self.synth
                    .note_on(9, click_note, if is_downbeat { 105 } else { 80 });
                self.active_notes.push(NoteOffEntry {
                    channel: 9,
                    midi_note: click_note,
                    end_tick: cur_tick + 120,
                });
            }
        }

        if cur_tick >= self.timeline.total_ticks && self.timeline.total_ticks > 0 {
            cur_tick = self.timeline.total_ticks;
            self.synth.note_off_all();
            self.active_notes.clear();
            self.status = PlaybackStatus::Stopped;
            self.current_tick_f = 0.0;
        } else {
            self.current_tick_f = next_tick_f;
        }

        let _ = cur_tick;
        self.synth.render(l, r);
    }
}

enum AudioThreadMsg {
    LoadTimeline(CompiledTimelinePayload),
    SetSoundFont(Option<Arc<SoundFont>>),
    Play(Option<u64>),
    Pause,
    Stop,
    Seek(u64),
    SetTempo(f64),
    SetMasterVolume(f32),
    SetTrackMix(String, AudioTrackMixPayload),
    SetLoopRange(Option<AudioLoopRangePayload>),
    SetMetronome(bool),
}

struct SharedAudioTelemetry {
    status: AtomicU8,
    current_tick: AtomicU64,
    total_ticks: AtomicU64,
    tempo_bits: AtomicU64,
    master_volume_bits: AtomicU32,
    metronome_enabled: AtomicBool,
}

impl SharedAudioTelemetry {
    fn new() -> Self {
        Self {
            status: AtomicU8::new(PlaybackStatus::Stopped.to_u8()),
            current_tick: AtomicU64::new(0),
            total_ticks: AtomicU64::new(0),
            tempo_bits: AtomicU64::new(100.0_f64.to_bits()),
            master_volume_bits: AtomicU32::new(0.85_f32.to_bits()),
            metronome_enabled: AtomicBool::new(false),
        }
    }
}

enum WorkerCtrlMsg {
    EnsureStream,
    Audio(AudioThreadMsg),
    Shutdown,
}

pub struct AudioManager {
    ctrl_tx: Sender<WorkerCtrlMsg>,
    telemetry: Arc<SharedAudioTelemetry>,
    meta: std::sync::Mutex<AudioMetaState>,
}

struct AudioMetaState {
    sound_font: Option<Arc<SoundFont>>,
    sound_font_name: Option<String>,
    loop_range: Option<AudioLoopRangePayload>,
    last_timeline: Option<CompiledTimelinePayload>,
}

impl AudioManager {
    pub fn new() -> Self {
        let (ctrl_tx, ctrl_rx) = unbounded::<WorkerCtrlMsg>();
        let telemetry = Arc::new(SharedAudioTelemetry::new());
        let telemetry_clone = Arc::clone(&telemetry);

        thread::spawn(move || {
            run_audio_supervisor(ctrl_rx, telemetry_clone);
        });

        Self {
            ctrl_tx,
            telemetry,
            meta: std::sync::Mutex::new(AudioMetaState {
                sound_font: None,
                sound_font_name: None,
                loop_range: None,
                last_timeline: None,
            }),
        }
    }

    pub fn initialize(&self) -> AppResult<()> {
        self.ctrl_tx
            .send(WorkerCtrlMsg::EnsureStream)
            .map_err(|e| AppError::Audio(format!("Audio supervisor unreachable: {e}")))?;
        Ok(())
    }

    pub fn load_sound_font(&self, file_path: &str) -> AppResult<String> {
        let path = Path::new(file_path);
        if !path.exists() {
            return Err(AppError::Io(format!("SoundFont not found: {file_path}")));
        }

        let file = File::open(path)?;
        let mut reader = BufReader::new(file);
        let sf = SoundFont::new(&mut reader)
            .map_err(|e| AppError::Audio(format!("Invalid SF2 SoundFont: {e}")))?;
        let arc_sf = Arc::new(sf);
        let sf_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("soundfont.sf2")
            .to_string();

        {
            let mut meta = self
                .meta
                .lock()
                .map_err(|_| AppError::Audio("Audio meta lock poisoned".into()))?;
            meta.sound_font = Some(Arc::clone(&arc_sf));
            meta.sound_font_name = Some(sf_name.clone());
        }

        self.send_audio(AudioThreadMsg::SetSoundFont(Some(arc_sf)))?;
        Ok(sf_name)
    }

    pub fn unload_sound_font(&self) -> AppResult<()> {
        {
            let mut meta = self
                .meta
                .lock()
                .map_err(|_| AppError::Audio("Audio meta lock poisoned".into()))?;
            meta.sound_font = None;
            meta.sound_font_name = None;
        }
        self.send_audio(AudioThreadMsg::SetSoundFont(None))
    }

    pub fn load_timeline(&self, timeline: CompiledTimelinePayload) -> AppResult<()> {
        self.telemetry
            .total_ticks
            .store(timeline.total_ticks, Ordering::Relaxed);
        self.telemetry
            .tempo_bits
            .store(timeline.tempo.to_bits(), Ordering::Relaxed);
        {
            let mut meta = self
                .meta
                .lock()
                .map_err(|_| AppError::Audio("Audio meta lock poisoned".into()))?;
            meta.last_timeline = Some(timeline.clone());
        }
        self.send_audio(AudioThreadMsg::LoadTimeline(timeline))
    }

    pub fn play(&self, from_tick: Option<u64>) -> AppResult<()> {
        self.initialize()?;
        self.send_audio(AudioThreadMsg::Play(from_tick))
    }

    pub fn pause(&self) -> AppResult<()> {
        self.send_audio(AudioThreadMsg::Pause)
    }

    pub fn stop(&self) -> AppResult<()> {
        self.send_audio(AudioThreadMsg::Stop)
    }

    pub fn seek(&self, tick: u64) -> AppResult<()> {
        self.send_audio(AudioThreadMsg::Seek(tick))
    }

    pub fn set_tempo(&self, bpm: f64) -> AppResult<()> {
        let clamped = bpm.clamp(20.0, 300.0);
        self.telemetry
            .tempo_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
        self.send_audio(AudioThreadMsg::SetTempo(clamped))
    }

    pub fn set_master_volume(&self, volume: f32) -> AppResult<()> {
        let clamped = volume.clamp(0.0, 1.5);
        self.telemetry
            .master_volume_bits
            .store(clamped.to_bits(), Ordering::Relaxed);
        self.send_audio(AudioThreadMsg::SetMasterVolume(clamped))
    }

    pub fn set_track_mix(&self, part_id: String, mix: AudioTrackMixPayload) -> AppResult<()> {
        self.send_audio(AudioThreadMsg::SetTrackMix(part_id, mix))
    }

    pub fn set_loop_range(&self, range: Option<AudioLoopRangePayload>) -> AppResult<()> {
        {
            let mut meta = self
                .meta
                .lock()
                .map_err(|_| AppError::Audio("Audio meta lock poisoned".into()))?;
            meta.loop_range = range.clone();
        }
        self.send_audio(AudioThreadMsg::SetLoopRange(range))
    }

    pub fn set_metronome(&self, enabled: bool) -> AppResult<()> {
        self.telemetry
            .metronome_enabled
            .store(enabled, Ordering::Relaxed);
        self.send_audio(AudioThreadMsg::SetMetronome(enabled))
    }

    pub fn get_state(&self) -> AppResult<AudioEngineStateDto> {
        let meta = self
            .meta
            .lock()
            .map_err(|_| AppError::Audio("Audio meta lock poisoned".into()))?;
        Ok(AudioEngineStateDto {
            status: PlaybackStatus::from_u8(self.telemetry.status.load(Ordering::Relaxed)),
            current_tick: self.telemetry.current_tick.load(Ordering::Relaxed),
            total_ticks: self.telemetry.total_ticks.load(Ordering::Relaxed),
            tempo: f64::from_bits(self.telemetry.tempo_bits.load(Ordering::Relaxed)),
            master_volume: f32::from_bits(
                self.telemetry.master_volume_bits.load(Ordering::Relaxed),
            ),
            metronome_enabled: self.telemetry.metronome_enabled.load(Ordering::Relaxed),
            sound_font_name: meta.sound_font_name.clone(),
            loop_range: meta.loop_range.clone(),
        })
    }

    pub fn export_wav(
        &self,
        timeline: CompiledTimelinePayload,
        output_path: &str,
    ) -> AppResult<()> {
        let sf = {
            let meta = self
                .meta
                .lock()
                .map_err(|_| AppError::Audio("Audio meta lock poisoned".into()))?;
            meta.sound_font.clone()
        };

        render_timeline_to_wav(&timeline, sf.as_ref(), Path::new(output_path))
    }

    fn send_audio(&self, msg: AudioThreadMsg) -> AppResult<()> {
        self.ctrl_tx
            .send(WorkerCtrlMsg::Audio(msg))
            .map_err(|e| AppError::Audio(format!("Failed to dispatch audio command: {e}")))
    }
}

impl Drop for AudioManager {
    fn drop(&mut self) {
        let _ = self.ctrl_tx.send(WorkerCtrlMsg::Shutdown);
    }
}

impl Default for AudioManager {
    fn default() -> Self {
        Self::new()
    }
}

fn run_audio_supervisor(ctrl_rx: Receiver<WorkerCtrlMsg>, telemetry: Arc<SharedAudioTelemetry>) {
    let mut stream_handle: Option<cpal::Stream> = None;
    let mut audio_tx: Option<Sender<AudioThreadMsg>> = None;
    let mut pending_msgs: Vec<AudioThreadMsg> = Vec::new();

    while let Ok(msg) = ctrl_rx.recv() {
        match msg {
            WorkerCtrlMsg::Shutdown => {
                drop(stream_handle.take());
                break;
            }
            WorkerCtrlMsg::EnsureStream => {
                if stream_handle.is_none() {
                    match start_output_stream(Arc::clone(&telemetry)) {
                        Ok((stream, tx)) => {
                            for pending in pending_msgs.drain(..) {
                                let _ = tx.send(pending);
                            }
                            audio_tx = Some(tx);
                            stream_handle = Some(stream);
                        }
                        Err(err) => {
                            eprintln!("Audio stream initialization warning: {err}");
                        }
                    }
                }
            }
            WorkerCtrlMsg::Audio(cmd) => {
                if let Some(ref tx) = audio_tx {
                    let _ = tx.send(cmd);
                } else {
                    pending_msgs.push(cmd);
                }
            }
        }
    }
}

fn start_output_stream(
    telemetry: Arc<SharedAudioTelemetry>,
) -> AppResult<(cpal::Stream, Sender<AudioThreadMsg>)> {
    let host = cpal::default_host();
    let device = host
        .default_output_device()
        .ok_or_else(|| AppError::Audio("No default audio output device found".into()))?;
    let supported = device
        .default_output_config()
        .map_err(|e| AppError::Audio(format!("No supported audio output config: {e}")))?;

    let sample_format = supported.sample_format();
    let sample_rate = supported.sample_rate();
    let config = supported.config();

    let (cmd_tx, cmd_rx) = unbounded::<AudioThreadMsg>();
    let seq = SequencerEngine::new(sample_rate, None)?;

    let stream = match sample_format {
        cpal::SampleFormat::F32 => {
            build_typed_stream::<f32>(&device, config, seq, cmd_rx, telemetry)?
        }
        cpal::SampleFormat::I16 => {
            build_typed_stream::<i16>(&device, config, seq, cmd_rx, telemetry)?
        }
        cpal::SampleFormat::U16 => {
            build_typed_stream::<u16>(&device, config, seq, cmd_rx, telemetry)?
        }
        other => {
            return Err(AppError::Audio(format!(
                "Unsupported audio sample format: {other:?}"
            )));
        }
    };

    stream
        .play()
        .map_err(|e| AppError::Audio(format!("Failed to start audio stream: {e}")))?;

    Ok((stream, cmd_tx))
}

fn build_typed_stream<T>(
    device: &cpal::Device,
    config: StreamConfig,
    mut seq: SequencerEngine,
    cmd_rx: Receiver<AudioThreadMsg>,
    telemetry: Arc<SharedAudioTelemetry>,
) -> AppResult<cpal::Stream>
where
    T: SizedSample + FromSample<f32>,
{
    let channels = usize::from(config.channels.max(1));
    let mut left_scratch = vec![0.0_f32; MAX_RENDER_CHUNK];
    let mut right_scratch = vec![0.0_f32; MAX_RENDER_CHUNK];

    let stream = device
        .build_output_stream(
            config,
            move |data: &mut [T], _: &cpal::OutputCallbackInfo| {
                while let Ok(cmd) = cmd_rx.try_recv() {
                    match cmd {
                        AudioThreadMsg::LoadTimeline(tl) => seq.load_timeline(tl),
                        AudioThreadMsg::SetSoundFont(sf) => {
                            let _ = seq.set_sound_font(sf.as_ref());
                        }
                        AudioThreadMsg::Play(from_tick) => {
                            if let Some(t) = from_tick {
                                seq.seek_tick(t);
                            }
                            seq.status = PlaybackStatus::Playing;
                        }
                        AudioThreadMsg::Pause => {
                            seq.synth.note_off_all();
                            seq.active_notes.clear();
                            seq.status = PlaybackStatus::Paused;
                        }
                        AudioThreadMsg::Stop => {
                            seq.status = PlaybackStatus::Stopped;
                            seq.seek_tick(0);
                        }
                        AudioThreadMsg::Seek(tick) => seq.seek_tick(tick),
                        AudioThreadMsg::SetTempo(bpm) => {
                            seq.tempo_bpm = bpm.clamp(20.0, 300.0);
                        }
                        AudioThreadMsg::SetMasterVolume(vol) => {
                            seq.master_volume = vol.clamp(0.0, 1.5);
                            seq.synth.set_master_volume(seq.master_volume);
                        }
                        AudioThreadMsg::SetTrackMix(part_id, mix) => {
                            seq.update_track_mix(&part_id, mix);
                        }
                        AudioThreadMsg::SetLoopRange(range) => {
                            seq.loop_range = range;
                        }
                        AudioThreadMsg::SetMetronome(enabled) => {
                            seq.metronome_enabled = enabled;
                        }
                    }
                }

                let total_frames = data.len() / channels;
                let mut offset_frames = 0;

                while offset_frames < total_frames {
                    let chunk = (total_frames - offset_frames).min(MAX_RENDER_CHUNK);
                    seq.step_frames(chunk, &mut left_scratch, &mut right_scratch);

                    for i in 0..chunk {
                        let l_val = left_scratch.get(i).copied().unwrap_or(0.0).clamp(-1.0, 1.0);
                        let r_val = right_scratch
                            .get(i)
                            .copied()
                            .unwrap_or(0.0)
                            .clamp(-1.0, 1.0);
                        let frame_base = (offset_frames + i) * channels;

                        if channels == 1 {
                            let mono = T::from_sample((l_val + r_val) * 0.5);
                            if let Some(out) = data.get_mut(frame_base) {
                                *out = mono;
                            }
                        } else {
                            if let Some(out_l) = data.get_mut(frame_base) {
                                *out_l = T::from_sample(l_val);
                            }
                            if let Some(out_r) = data.get_mut(frame_base + 1) {
                                *out_r = T::from_sample(r_val);
                            }
                        }
                    }

                    offset_frames += chunk;
                }

                telemetry
                    .status
                    .store(seq.status.to_u8(), Ordering::Relaxed);
                telemetry
                    .current_tick
                    .store(seq.current_tick_f as u64, Ordering::Relaxed);
            },
            |err| {
                eprintln!("Audio output stream error: {err}");
            },
            None,
        )
        .map_err(|e| AppError::Audio(format!("Failed to build output stream: {e}")))?;

    Ok(stream)
}

pub fn render_timeline_to_wav(
    timeline: &CompiledTimelinePayload,
    sound_font: Option<&Arc<SoundFont>>,
    output_path: &Path,
) -> AppResult<()> {
    let mut seq = SequencerEngine::new(DEFAULT_WAV_SAMPLE_RATE, sound_font)?;
    seq.load_timeline(timeline.clone());
    seq.status = PlaybackStatus::Playing;

    let tail_frames = usize::try_from((DEFAULT_WAV_SAMPLE_RATE as u64 * 6) / 10).unwrap_or(26_460);
    let mut left_buf = vec![0.0_f32; MAX_RENDER_CHUNK];
    let mut right_buf = vec![0.0_f32; MAX_RENDER_CHUNK];
    let mut pcm_samples: Vec<i16> = Vec::new();

    let max_total_frames =
        usize::try_from(DEFAULT_WAV_SAMPLE_RATE as u64 * 1800).unwrap_or(usize::MAX);
    let mut rendered_frames = 0;

    while seq.status == PlaybackStatus::Playing && rendered_frames < max_total_frames {
        seq.step_frames(MAX_RENDER_CHUNK, &mut left_buf, &mut right_buf);
        append_pcm_chunk(&left_buf, &right_buf, MAX_RENDER_CHUNK, &mut pcm_samples);
        rendered_frames += MAX_RENDER_CHUNK;
    }

    let mut tail_done = 0;
    while tail_done < tail_frames {
        let chunk = (tail_frames - tail_done).min(MAX_RENDER_CHUNK);
        seq.step_frames(chunk, &mut left_buf, &mut right_buf);
        append_pcm_chunk(&left_buf, &right_buf, chunk, &mut pcm_samples);
        tail_done += chunk;
    }

    write_wav_atomic(output_path, DEFAULT_WAV_SAMPLE_RATE, &pcm_samples)
}

fn append_pcm_chunk(left: &[f32], right: &[f32], frames: usize, out: &mut Vec<i16>) {
    for i in 0..frames {
        let l = (left.get(i).copied().unwrap_or(0.0).clamp(-1.0, 1.0) * 32767.0) as i16;
        let r = (right.get(i).copied().unwrap_or(0.0).clamp(-1.0, 1.0) * 32767.0) as i16;
        out.push(l);
        out.push(r);
    }
}

fn write_wav_atomic(target: &Path, sample_rate: u32, pcm_interleaved: &[i16]) -> AppResult<()> {
    let file_name = target
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or_else(|| AppError::Io("Invalid WAV output path".into()))?;
    let tmp_path = target.with_file_name(format!(".{file_name}.tmp"));

    let data_bytes = u32::try_from(pcm_interleaved.len() * 2)
        .map_err(|_| AppError::Audio("WAV export exceeds 4GB limit".into()))?;
    let riff_size = 36_u32
        .checked_add(data_bytes)
        .ok_or_else(|| AppError::Audio("WAV size overflow".into()))?;
    let byte_rate = sample_rate * 4;

    {
        let file = File::create(&tmp_path)?;
        let mut w = BufWriter::new(file);

        w.write_all(b"RIFF")?;
        w.write_all(&riff_size.to_le_bytes())?;
        w.write_all(b"WAVE")?;
        w.write_all(b"fmt ")?;
        w.write_all(&16_u32.to_le_bytes())?;
        w.write_all(&1_u16.to_le_bytes())?;
        w.write_all(&2_u16.to_le_bytes())?;
        w.write_all(&sample_rate.to_le_bytes())?;
        w.write_all(&byte_rate.to_le_bytes())?;
        w.write_all(&4_u16.to_le_bytes())?;
        w.write_all(&16_u16.to_le_bytes())?;
        w.write_all(b"data")?;
        w.write_all(&data_bytes.to_le_bytes())?;

        for sample in pcm_interleaved {
            w.write_all(&sample.to_le_bytes())?;
        }
        w.flush()?;
    }

    fs::rename(&tmp_path, target)?;
    Ok(())
}

pub fn find_system_default_soundfont() -> Option<PathBuf> {
    let candidates = [
        "/usr/share/sounds/sf2/TimGM6mb.sf2",
        "/usr/share/sounds/sf2/default-GM.sf2",
        "/usr/share/soundfonts/default.sf2",
    ];
    candidates
        .iter()
        .map(PathBuf::from)
        .find(|path| path.exists())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_timeline() -> CompiledTimelinePayload {
        CompiledTimelinePayload {
            tempo: 120.0,
            total_ticks: 1920,
            tracks: vec![
                AudioTrackPayload {
                    part_id: "part_soprano".into(),
                    channel: 0,
                    midi_program: 52,
                    volume: 0.9,
                    pan: 0.0,
                    muted: false,
                    solo: false,
                },
                AudioTrackPayload {
                    part_id: "part_bass".into(),
                    channel: 1,
                    midi_program: 52,
                    volume: 0.8,
                    pan: 0.0,
                    muted: false,
                    solo: true,
                },
            ],
            notes: vec![AudioNotePayload {
                channel: 0,
                midi_note: 69,
                velocity: 100,
                start_tick: 0,
                end_tick: 960,
                part_id: "part_soprano".into(),
                item_id: "n1".into(),
                measure_index: 0,
            }],
            measures: vec![MeasureSpanPayload {
                measure_index: 0,
                start_tick: 0,
                end_tick: 1920,
                beats: 2,
                beat_type: 4,
            }],
        }
    }

    #[test]
    fn renders_offline_wav_with_non_zero_audio_samples() -> AppResult<()> {
        let mut tl = sample_timeline();
        if let Some(t) = tl.tracks.get_mut(1) {
            t.solo = false;
        }

        let wav_path =
            std::env::temp_dir().join(format!("openwkscore_audio_test_{}.wav", std::process::id()));
        let _ = fs::remove_file(&wav_path);

        render_timeline_to_wav(&tl, None, &wav_path)?;

        let bytes = fs::read(&wav_path)?;
        assert!(bytes.len() > 44);
        assert_eq!(&bytes[0..4], b"RIFF");
        assert_eq!(&bytes[8..12], b"WAVE");
        let has_signal = bytes[44..].iter().any(|&b| b != 0);
        assert!(has_signal);

        let _ = fs::remove_file(&wav_path);
        Ok(())
    }

    #[test]
    fn sequencer_handles_loop_and_playback_progression() -> AppResult<()> {
        let mut seq = SequencerEngine::new(44_100, None)?;
        let tl = sample_timeline();
        seq.load_timeline(tl);
        seq.loop_range = Some(AudioLoopRangePayload {
            start_tick: 0,
            end_tick: 960,
        });
        seq.status = PlaybackStatus::Playing;

        let mut l = vec![0.0_f32; 512];
        let mut r = vec![0.0_f32; 512];

        for _ in 0..80 {
            seq.step_frames(512, &mut l, &mut r);
        }

        assert_eq!(seq.status, PlaybackStatus::Playing);
        assert!((seq.current_tick_f as u64) < 960);
        Ok(())
    }
}
