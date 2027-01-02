import {
    Accidental,
    Annotation,
    Barline,
    Beam,
    Dot,
    Formatter,
    Renderer,
    Stave,
    StaveConnector,
    StaveNote,
    Voice,
    type RenderContext,
} from "vexflow/bravura";
import {
    getEffectiveKeySignature,
    getEffectiveTimeSignature,
    type Barline as DomainBarline,
    type Clef,
    type MusicItem,
    type Part,
    type Score,
    type Staff,
} from "@/domain";
import {
    A4_LAYOUT_DEFAULTS,
    hitTestRenderedBoxes,
    type LayoutPage,
    type LayoutSystem,
} from "@/presentation/layout/layout-engine";
import type {
    NotationRenderer,
    RenderPageInput,
    RenderResult,
    RenderedHitBox,
} from "./contracts";
import {
    toVexAccidental,
    toVexClef,
    toVexDuration,
    toVexKeySignature,
    toVexPitchKey,
} from "./vexflow-mapper";

const ENGRAVING_FONT = "Georgia, 'Times New Roman', serif";

function mapBarlineType(barline: DomainBarline | undefined): number {
    switch (barline) {
        case "double":
            return Barline.type.DOUBLE;
        case "final":
            return Barline.type.END;
        case "repeat-end":
            return Barline.type.REPEAT_END;
        case "repeat-start":
            return Barline.type.REPEAT_BEGIN;
        case "regular":
        case undefined:
            return Barline.type.SINGLE;
    }
}

// Position verticale standard du silence selon la cle
function getRestKeyForClef(clef: Clef): string {
    switch (clef) {
        case "bass":
            return "d/3";
        case "alto":
            return "c/4";
        case "tenor":
            return "a/3";
        case "treble":
        case "treble-8vb":
        case "percussion":
            return "b/4";
    }
}

function getEffectiveClef(staff: Staff, measureIndex: number): Clef {
    for (let i = measureIndex; i >= 0; i -= 1) {
        const m = staff.measures[i];
        if (m?.clef) return m.clef;
    }
    return staff.clef;
}

function appendSvgText(
    svg: SVGSVGElement,
    text: string,
    attrs: {
        x: number;
        y: number;
        anchor: "start" | "middle" | "end";
        size: number;
        weight?: string;
        style?: string;
        fill?: string;
        fontFamily?: string;
    },
): void {
    const el = document.createElementNS("http://www.w3.org/2000/svg", "text");
    el.setAttribute("x", String(attrs.x));
    el.setAttribute("y", String(attrs.y));
    el.setAttribute("text-anchor", attrs.anchor);
    el.setAttribute("font-size", String(attrs.size));
    el.setAttribute("font-family", attrs.fontFamily ?? ENGRAVING_FONT);
    if (attrs.weight) el.setAttribute("font-weight", attrs.weight);
    if (attrs.style) el.setAttribute("font-style", attrs.style);
    el.setAttribute("fill", attrs.fill ?? "#111827");
    el.textContent = text;
    svg.appendChild(el);
}

interface PendingMeasureVoice {
    readonly part: Part;
    readonly staff: Staff;
    readonly measureIndex: number;
    readonly voiceNumber: number;
    readonly vexStave: Stave;
    readonly vexVoice: Voice;
    readonly beams: Beam[];
    readonly noteEntries: readonly {
        readonly item: MusicItem;
        readonly itemIndex: number;
        readonly vexNote: StaveNote;
    }[];
}

export class VexFlowRenderer implements NotationRenderer {
    private lastHitBoxes: RenderedHitBox[] = [];

    async renderPage(
        container: HTMLElement,
        input: RenderPageInput,
    ): Promise<RenderResult> {
        if (!(container instanceof HTMLDivElement)) {
            throw new Error("VexFlowRenderer requires an HTMLDivElement container");
        }

        container.innerHTML = "";
        const { page, score, zoom, selectedItemId } = input;
        const hitBoxes: RenderedHitBox[] = [];

        const renderer = new Renderer(container, Renderer.Backends.SVG);
        renderer.resize(page.width * zoom, page.height * zoom);
        const context = renderer.getContext();

        // Configurer un viewBox logique A4 : le zoom reste vectoriel et instantane
        const svg = container.querySelector("svg");
        if (svg) {
            svg.setAttribute("viewBox", `0 0 ${page.width} ${page.height}`);
            svg.setAttribute("width", String(Math.round(page.width * zoom)));
            svg.setAttribute("height", String(Math.round(page.height * zoom)));
            svg.style.display = "block";
        }

        if (page.pageIndex === 0 && svg) {
            this.drawPageHeader(svg, score, page.width);
        }

        for (let sIdx = 0; sIdx < page.systems.length; sIdx += 1) {
            const system = page.systems[sIdx];
            if (!system) continue;
            this.renderSystem(
                context,
                svg,
                score,
                page,
                system,
                sIdx,
                selectedItemId,
                hitBoxes,
            );
        }

        if (svg) {
            this.drawPageFooter(svg, page.pageIndex + 1, page.width, page.height);
        }
        this.lastHitBoxes = hitBoxes;

        return {
            width: page.width * zoom,
            height: page.height * zoom,
            hitBoxes,
        };
    }

    hitTest(x: number, y: number): RenderedHitBox | null {
        return hitTestRenderedBoxes(this.lastHitBoxes, x, y);
    }

    dispose(): void {
        this.lastHitBoxes = [];
    }

    private drawPageHeader(
        svg: SVGSVGElement,
        score: Score,
        pageWidth: number,
    ): void {
        appendSvgText(svg, score.title, {
            x: pageWidth / 2,
            y: 62,
            anchor: "middle",
            size: 24,
            weight: "700",
        });

        if (score.subtitle) {
            appendSvgText(svg, score.subtitle, {
                x: pageWidth / 2,
                y: 84,
                anchor: "middle",
                size: 13,
                fill: "#4b5563",
            });
        }

        if (score.composer) {
            appendSvgText(svg, score.composer, {
                x: pageWidth - A4_LAYOUT_DEFAULTS.marginRight,
                y: 102,
                anchor: "end",
                size: 12,
                style: "italic",
                fill: "#1f2937",
            });
        }

        appendSvgText(svg, `♩ = ${score.tempo}`, {
            x: A4_LAYOUT_DEFAULTS.marginLeft,
            y: 102,
            anchor: "start",
            size: 12,
            weight: "600",
            fill: "#1f2937",
        });
    }

    private drawPageFooter(
        svg: SVGSVGElement,
        pageNumber: number,
        pageWidth: number,
        pageHeight: number,
    ): void {
        appendSvgText(svg, String(pageNumber), {
            x: pageWidth / 2,
            y: pageHeight - 20,
            anchor: "middle",
            size: 11,
            fill: "#6b7280",
        });
    }

    private renderSystem(
        context: RenderContext,
        svg: SVGSVGElement | null,
        score: Score,
        page: LayoutPage,
        system: LayoutSystem,
        systemIndexInPage: number,
        selectedItemId: string | undefined,
        hitBoxes: RenderedHitBox[],
    ): void {
        const systemStavesFirstCol: Stave[] = [];
        const stavesByPartFirstCol: Map<number, Stave[]> = new Map();

        // Numero de mesure au debut du systeme (a partir du 2e systeme, style MuseScore)
        const firstSlot = system.measures[0];
        if (svg && firstSlot && firstSlot.measureIndex > 0) {
            appendSvgText(svg, String(firstSlot.measureIndex + 1), {
                x: firstSlot.x,
                y: system.y - 6,
                anchor: "start",
                size: 10,
                style: "italic",
                fill: "#4b5563",
            });
        }

        // Boucle par colonne (mesure) pour aligner toutes les portees verticalement
        for (let colIdx = 0; colIdx < system.measures.length; colIdx += 1) {
            const slot = system.measures[colIdx];
            if (!slot) continue;

            const isFirstInSystem = colIdx === 0;
            const columnStaves: {
                part: Part;
                staff: Staff;
                partIndex: number;
                vexStave: Stave;
            }[] = [];

            let maxNoteStartX = slot.x;

            for (const offset of system.staffOffsetsY) {
                const part = score.parts[offset.partIndex];
                const staff = part?.staves[offset.staffIndex];
                const measure = staff?.measures[slot.measureIndex];
                if (!part || !staff || !measure) continue;

                const staveY = system.y + offset.offsetY;
                const vexStave = new Stave(slot.x, staveY, slot.width);
                const effectiveClef = getEffectiveClef(staff, slot.measureIndex);
                const effectiveKey = getEffectiveKeySignature(
                    score,
                    staff,
                    slot.measureIndex,
                );
                const effectiveTime = getEffectiveTimeSignature(
                    score,
                    staff,
                    slot.measureIndex,
                );

                const prevMeasure =
                    slot.measureIndex > 0
                        ? staff.measures[slot.measureIndex - 1]
                        : undefined;

                if (isFirstInSystem || measure.clef) {
                    const clefSpec = toVexClef(effectiveClef);
                    vexStave.addClef(clefSpec.type, "default", clefSpec.annotation);
                }

                if (
                    isFirstInSystem ||
                    (measure.keySignature &&
                        (measure.keySignature.fifths !== prevMeasure?.keySignature?.fifths ||
                            measure.keySignature.mode !== prevMeasure?.keySignature?.mode))
                ) {
                    vexStave.addKeySignature(toVexKeySignature(effectiveKey));
                }

                if (slot.measureIndex === 0 || measure.timeSignature) {
                    vexStave.addTimeSignature(
                        `${effectiveTime.beats}/${effectiveTime.beatType}`,
                    );
                }

                if (measure.barline === "repeat-start") {
                    vexStave.setBegBarType(Barline.type.REPEAT_BEGIN);
                } else if (measure.barline && measure.barline !== "regular") {
                    vexStave.setEndBarType(mapBarlineType(measure.barline));
                }

                // Nom d'instrument aligne a droite dans la marge gauche (complet page 1, abrege ensuite)
                if (svg && isFirstInSystem && offset.staffIndex === 0) {
                    const isFirstSystemEver =
                        page.pageIndex === 0 && systemIndexInPage === 0;
                    const label = isFirstSystemEver
                        ? part.instrument.name
                        : part.instrument.shortName;
                    const partStaveCount = part.staves.length;
                    const centerOffsetY =
                        partStaveCount === 2
                            ? 44 + A4_LAYOUT_DEFAULTS.staffHeight / 2
                            : 44;

                    appendSvgText(svg, label, {
                        x: slot.x - 14,
                        y: staveY + centerOffsetY,
                        anchor: "end",
                        size: 11,
                        fill: "#1f2937",
                    });
                }

                // Force le calcul interne de la largeur des cles/armures avant d'aligner noteStartX
                vexStave.format();
                maxNoteStartX = Math.max(maxNoteStartX, vexStave.getNoteStartX());
                columnStaves.push({
                    part,
                    staff,
                    partIndex: offset.partIndex,
                    vexStave,
                });

                if (isFirstInSystem) {
                    systemStavesFirstCol.push(vexStave);
                    const list = stavesByPartFirstCol.get(offset.partIndex) ?? [];
                    list.push(vexStave);
                    stavesByPartFirstCol.set(offset.partIndex, list);
                }
            }

            // Aligner le point de depart des notes puis construire les voix par portee
            const pendingVoices: PendingMeasureVoice[] = [];
            const voicesGroupedByStave: Voice[][] = [];
            const allColumnVoices: Voice[] = [];

            for (const entry of columnStaves) {
                entry.vexStave.setNoteStartX(maxNoteStartX);
                entry.vexStave.setContext(context).draw();

                hitBoxes.push({
                    kind: "measure",
                    partId: entry.part.id,
                    staffId: entry.staff.id,
                    measureIndex: slot.measureIndex,
                    box: {
                        x: entry.vexStave.getX(),
                        y: entry.vexStave.getY(),
                        width: entry.vexStave.getWidth(),
                        height: entry.vexStave.getHeight(),
                    },
                });

                const measure = entry.staff.measures[slot.measureIndex];
                if (!measure) continue;

                const effectiveClef = getEffectiveClef(entry.staff, slot.measureIndex);
                const effectiveTime = getEffectiveTimeSignature(
                    score,
                    entry.staff,
                    slot.measureIndex,
                );

                const staveVoices: Voice[] = [];

                for (const voice of measure.voices) {
                    if (voice.items.length === 0) continue;

                    const noteEntries: {
                        item: MusicItem;
                        itemIndex: number;
                        vexNote: StaveNote;
                    }[] = [];

                    for (let iIdx = 0; iIdx < voice.items.length; iIdx += 1) {
                        const item = voice.items[iIdx];
                        if (!item) continue;

                        const vexNote = this.buildVexNote(
                            item,
                            effectiveClef,
                            selectedItemId === item.id,
                        );
                        noteEntries.push({ item, itemIndex: iIdx, vexNote });
                    }

                    const vexNotes = noteEntries.map((n) => n.vexNote);
                    const vexVoice = new Voice({
                        numBeats: effectiveTime.beats,
                        beatValue: effectiveTime.beatType,
                    })
                        .setMode(Voice.Mode.SOFT)
                        .addTickables(vexNotes);

                    const beams = Beam.generateBeams(vexNotes);

                    staveVoices.push(vexVoice);
                    allColumnVoices.push(vexVoice);
                    pendingVoices.push({
                        part: entry.part,
                        staff: entry.staff,
                        measureIndex: slot.measureIndex,
                        voiceNumber: voice.number,
                        vexStave: entry.vexStave,
                        vexVoice,
                        beams,
                        noteEntries,
                    });
                }

                if (staveVoices.length > 0) {
                    voicesGroupedByStave.push(staveVoices);
                }
            }

            // IMPORTANT VexFlow : joinVoices() PAR PORTEE, puis format() SUR TOUTE LA COLONNE
            if (allColumnVoices.length > 0) {
                const formatter = new Formatter();
                for (const staveVoices of voicesGroupedByStave) {
                    formatter.joinVoices(staveVoices);
                }

                const formatWidth = Math.max(
                    48,
                    slot.x + slot.width - maxNoteStartX - 18,
                );
                formatter.format(allColumnVoices, formatWidth, { context });

                for (const pv of pendingVoices) {
                    pv.vexVoice.draw(context, pv.vexStave);
                    for (const beam of pv.beams) {
                        beam.setContext(context).draw();
                    }

                    for (const ne of pv.noteEntries) {
                        const bb = ne.vexNote.getBoundingBox();
                        if (bb) {
                            hitBoxes.push({
                                kind: "item",
                                partId: pv.part.id,
                                staffId: pv.staff.id,
                                measureIndex: pv.measureIndex,
                                voiceNumber: pv.voiceNumber,
                                itemId: ne.item.id,
                                itemIndex: ne.itemIndex,
                                box: {
                                    x: bb.getX(),
                                    y: bb.getY(),
                                    width: bb.getW(),
                                    height: bb.getH(),
                                },
                            });
                        }
                    }
                }
            }
        }

        // Connecteurs de systeme (ligne gauche + accolade Piano ou crochet Chorale)
        if (systemStavesFirstCol.length > 1) {
            const top = systemStavesFirstCol[0];
            const bottom = systemStavesFirstCol[systemStavesFirstCol.length - 1];
            if (top && bottom) {
                const singleLeft = StaveConnector.type.SINGLE_LEFT;
                if (singleLeft !== undefined) {
                    new StaveConnector(top, bottom)
                        .setType(singleLeft)
                        .setContext(context)
                        .draw();
                }

                const bracket = StaveConnector.type.BRACKET;
                if (score.parts.length > 1 && bracket !== undefined) {
                    new StaveConnector(top, bottom)
                        .setType(bracket)
                        .setContext(context)
                        .draw();
                }
            }
        }

        for (const partStaves of stavesByPartFirstCol.values()) {
            if (partStaves.length === 2) {
                const s1 = partStaves[0];
                const s2 = partStaves[1];
                const brace = StaveConnector.type.BRACE;
                if (s1 && s2 && brace !== undefined) {
                    new StaveConnector(s1, s2).setType(brace).setContext(context).draw();
                }
            }
        }
    }

    private buildVexNote(
        item: MusicItem,
        clef: Clef,
        isSelected: boolean,
    ): StaveNote {
        const vexClef = toVexClef(clef).type;
        let staveNote: StaveNote;

        if (item.kind === "rest") {
            staveNote = new StaveNote({
                keys: [getRestKeyForClef(clef)],
                duration: toVexDuration(item.duration, true),
                clef: vexClef,
                alignCenter: item.fullMeasure === true,
            });
        } else if (item.kind === "note") {
            staveNote = new StaveNote({
                keys: [toVexPitchKey(item.pitch)],
                duration: toVexDuration(item.duration, false),
                clef: vexClef,
                autoStem: true,
            });
            const acc = toVexAccidental(item.pitch.alter, item.pitch.accidental);
            if (acc) {
                staveNote.addModifier(new Accidental(acc), 0);
            }
        } else {
            staveNote = new StaveNote({
                keys: item.pitches.map(toVexPitchKey),
                duration: toVexDuration(item.duration, false),
                clef: vexClef,
                autoStem: true,
            });
            item.pitches.forEach((pitch, index) => {
                const acc = toVexAccidental(pitch.alter, pitch.accidental);
                if (acc) {
                    staveNote.addModifier(new Accidental(acc), index);
                }
            });
        }

        if (item.duration.dots > 0) {
            Dot.buildAndAttach([staveNote], { all: true });
        }

        // Paroles sous la note (police serif propre, style MuseScore)
        if (item.kind !== "rest" && item.lyrics && item.lyrics.length > 0) {
            const firstVerse = item.lyrics[0];
            if (firstVerse) {
                const text =
                    firstVerse.syllabic === "begin" || firstVerse.syllabic === "middle"
                        ? `${firstVerse.text}-`
                        : firstVerse.text;
                const annotation = new Annotation(text)
                    .setFont("Georgia, serif", 11, "normal")
                    .setVerticalJustification(Annotation.VerticalJustify.BOTTOM);
                staveNote.addModifier(annotation, 0);
            }
        }

        if (isSelected) {
            staveNote.setStyle({ fillStyle: "#2563eb", strokeStyle: "#2563eb" });
        }

        return staveNote;
    }
}