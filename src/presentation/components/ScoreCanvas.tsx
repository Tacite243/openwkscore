import { useEffect, useRef, useState } from "react";
import type { EntityId, Score } from "@/domain";
import type { LayoutPage } from "@/presentation/layout/layout-engine";
import type {
    NotationRenderer,
    RenderedHitBox,
} from "@/presentation/renderer/contracts";
import { VexFlowRenderer } from "@/presentation/renderer/vexflow-renderer";
import type { ZoomMode } from "@/presentation/stores/workspace-store";

interface ScoreCanvasProps {
    readonly score: Score;
    readonly page: LayoutPage;
    readonly zoomMode: ZoomMode;
    readonly customZoom: number;
    readonly selectedItemId?: EntityId;
    readonly playingItemIds?: readonly EntityId[];
    readonly onHitSelect?: (hit: RenderedHitBox | null) => void;
}

export function ScoreCanvas({
    score,
    page,
    zoomMode,
    customZoom,
    selectedItemId,
    playingItemIds,
    onHitSelect,
}: ScoreCanvasProps) {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<NotationRenderer | null>(null);
    const [fitZoom, setFitZoom] = useState<number>(1);

    // Mesure fluide de la largeur disponible pour le mode "fit-width"
    useEffect(() => {
        const wrapper = wrapperRef.current;
        if (!wrapper || zoomMode !== "fit-width") return;

        const updateZoom = (width: number) => {
            if (width <= 0) return;
            const computed = Math.max(
                0.45,
                Math.min(1.35, Number((width / page.width).toFixed(3))),
            );
            setFitZoom(computed);
        };

        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];
            if (entry) {
                updateZoom(entry.contentRect.width);
            }
        });
        observer.observe(wrapper);

        return () => observer.disconnect();
    }, [page.width, zoomMode]);

    const effectiveZoom = zoomMode === "fit-width" ? fitZoom : customZoom;

    useEffect(() => {
        const container = canvasRef.current;
        if (!container) return;

        const renderer = rendererRef.current ?? new VexFlowRenderer();
        rendererRef.current = renderer;

        let cancelled = false;
        void renderer
            .renderPage(container, {
                score,
                page,
                zoom: effectiveZoom,
                selectedItemId,
                playingItemIds,
            })
            .catch((err: unknown) => {
                if (!cancelled) {
                    console.error("NotationRenderer error:", err);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [score, page, effectiveZoom, selectedItemId, playingItemIds]);

    useEffect(() => {
        return () => {
            rendererRef.current?.dispose();
            rendererRef.current = null;
        };
    }, []);

    function handleClick(event: React.MouseEvent<HTMLDivElement>) {
        if (!onHitSelect || !rendererRef.current || !canvasRef.current) return;

        const rect = canvasRef.current.getBoundingClientRect();
        const logicalX = (event.clientX - rect.left) / effectiveZoom;
        const logicalY = (event.clientY - rect.top) / effectiveZoom;

        onHitSelect(rendererRef.current.hitTest(logicalX, logicalY));
    }

    return (
        <div ref={wrapperRef} className="flex w-full min-w-0 justify-center">
            <div
                ref={canvasRef}
                onClick={handleClick}
                className="max-w-full cursor-pointer select-none rounded-sm bg-white text-neutral-900 shadow-md ring-1 ring-border dark:ring-white/15"
                style={{
                    width: Math.round(page.width * effectiveZoom),
                    height: Math.round(page.height * effectiveZoom),
                }}
            />
        </div>
    );
}