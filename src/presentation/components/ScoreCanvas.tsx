import { useEffect, useRef } from "react";
import type { EntityId, Score } from "@/domain";
import type { LayoutPage } from "@/presentation/layout/layout-engine";
import type {
    NotationRenderer,
    RenderedHitBox,
} from "@/presentation/renderer/contracts";
import { VexFlowRenderer } from "@/presentation/renderer/vexflow-renderer";

interface ScoreCanvasProps {
    readonly score: Score;
    readonly page: LayoutPage;
    readonly zoom: number;
    readonly selectedItemId?: EntityId;
    readonly onHitSelect?: (hit: RenderedHitBox | null) => void;
}

export function ScoreCanvas({
    score,
    page,
    zoom,
    selectedItemId,
    onHitSelect,
}: ScoreCanvasProps) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const rendererRef = useRef<NotationRenderer | null>(null);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;

        const renderer = rendererRef.current ?? new VexFlowRenderer();
        rendererRef.current = renderer;

        let cancelled = false;
        void renderer
            .renderPage(container, { score, page, zoom, selectedItemId })
            .catch((err: unknown) => {
                if (!cancelled) {
                    console.error("NotationRenderer error:", err);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [score, page, zoom, selectedItemId]);

    useEffect(() => {
        return () => {
            rendererRef.current?.dispose();
            rendererRef.current = null;
        };
    }, []);

    function handleClick(event: React.MouseEvent<HTMLDivElement>) {
        if (!onHitSelect || !rendererRef.current || !containerRef.current) return;

        const rect = containerRef.current.getBoundingClientRect();
        // Convertir les pixels ecran en coordonnees logiques A4
        const logicalX = (event.clientX - rect.left) / zoom;
        const logicalY = (event.clientY - rect.top) / zoom;

        onHitSelect(rendererRef.current.hitTest(logicalX, logicalY));
    }

    return (
        <div
            ref={containerRef}
            onClick={handleClick}
            className="mx-auto cursor-pointer select-none rounded-sm bg-white shadow-md ring-1 ring-border"
            style={{
                width: Math.round(page.width * zoom),
                height: Math.round(page.height * zoom),
            }}
        />
    );
}