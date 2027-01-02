import type { Score } from "@/domain";
import type { RenderedHitBox } from "@/presentation/renderer/contracts";

export interface LayoutOptions {
    readonly pageWidth: number;
    readonly pageHeight: number;
    readonly marginTop: number;
    readonly marginBottom: number;
    readonly marginLeft: number;
    readonly marginRight: number;
    readonly staffHeight: number;
    readonly staffGap: number;
    readonly systemGap: number;
    readonly headerHeightFirstPage: number;
    readonly minMeasureWidth: number;
}

export const A4_LAYOUT_DEFAULTS: LayoutOptions = {
    pageWidth: 794,
    pageHeight: 1123,
    marginTop: 48,
    marginBottom: 48,
    marginLeft: 82,
    marginRight: 44,
    staffHeight: 70,
    staffGap: 28,
    systemGap: 54,
    headerHeightFirstPage: 90,
    minMeasureWidth: 145,
};

export interface MeasureLayoutSlot {
    readonly measureIndex: number;
    readonly x: number;
    readonly width: number;
}

export interface LayoutSystem {
    readonly systemIndex: number;
    readonly y: number;
    readonly height: number;
    readonly staffOffsetsY: readonly {
        readonly partIndex: number;
        readonly staffIndex: number;
        readonly offsetY: number;
    }[];
    readonly measures: readonly MeasureLayoutSlot[];
}

export interface LayoutPage {
    readonly pageIndex: number;
    readonly width: number;
    readonly height: number;
    readonly systems: readonly LayoutSystem[];
}

export interface ScoreLayout {
    readonly pages: readonly LayoutPage[];
    readonly totalMeasures: number;
}

// Estime la largeur ideale d'une mesure selon sa densite rythmique et ses symboles initiaux
function estimateMeasureWidth(
    score: Score,
    measureIndex: number,
    minWidth: number,
): number {
    let maxItemsInMeasure = 1;
    let hasSignatureChange = measureIndex === 0;

    for (const part of score.parts) {
        for (const staff of part.staves) {
            const measure = staff.measures[measureIndex];
            if (!measure) continue;

            if (measure.keySignature || measure.timeSignature || measure.clef) {
                hasSignatureChange = true;
            }
            for (const voice of measure.voices) {
                if (voice.items.length > maxItemsInMeasure) {
                    maxItemsInMeasure = voice.items.length;
                }
            }
        }
    }

    const contentBonus = Math.max(0, maxItemsInMeasure - 1) * 34;
    const headerBonus = hasSignatureChange ? 110 : 0;
    return minWidth + contentBonus + headerBonus;
}

// Precalcule la geometrie verticale des portees dans un systeme (O(staves))
function computeSystemVerticalGeometry(
    score: Score,
    options: LayoutOptions,
): {
    height: number;
    staffOffsetsY: { partIndex: number; staffIndex: number; offsetY: number }[];
} {
    const staffOffsetsY: {
        partIndex: number;
        staffIndex: number;
        offsetY: number;
    }[] = [];
    let cursorY = 0;

    score.parts.forEach((part, partIndex) => {
        part.staves.forEach((_staff, staffIndex) => {
            staffOffsetsY.push({ partIndex, staffIndex, offsetY: cursorY });
            cursorY += options.staffHeight + options.staffGap;
        });
    });

    const height =
        staffOffsetsY.length > 0 ? cursorY - options.staffGap : options.staffHeight;
    return { height, staffOffsetsY };
}

// Decoupe la partition en systemes justifies puis en pages A4
export function computeScoreLayout(
    score: Score,
    customOptions: Partial<LayoutOptions> = {},
): ScoreLayout {
    const options: LayoutOptions = { ...A4_LAYOUT_DEFAULTS, ...customOptions };
    const totalMeasures = score.parts[0]?.staves[0]?.measures.length ?? 0;
    if (totalMeasures === 0) {
        return { pages: [], totalMeasures: 0 };
    }

    const contentWidth =
        options.pageWidth - options.marginLeft - options.marginRight;
    const { height: systemHeight, staffOffsetsY } = computeSystemVerticalGeometry(
        score,
        options,
    );

    // Etape 1 : grouper les mesures par ligne (systeme) selon la largeur utile
    const rawSystems: { measureIndex: number; desiredWidth: number }[][] = [];
    let currentRow: { measureIndex: number; desiredWidth: number }[] = [];
    let currentRowWidth = 0;

    for (let m = 0; m < totalMeasures; m += 1) {
        const desiredWidth = Math.min(
            contentWidth,
            estimateMeasureWidth(score, m, options.minMeasureWidth),
        );

        if (currentRow.length > 0 && currentRowWidth + desiredWidth > contentWidth) {
            rawSystems.push(currentRow);
            currentRow = [{ measureIndex: m, desiredWidth }];
            currentRowWidth = desiredWidth;
        } else {
            currentRow.push({ measureIndex: m, desiredWidth });
            currentRowWidth += desiredWidth;
        }
    }
    if (currentRow.length > 0) {
        rawSystems.push(currentRow);
    }

    // Etape 2 : repartir les systemes sur les pages A4 et justifier la largeur de chaque ligne
    const pages: LayoutPage[] = [];
    let pageSystems: LayoutSystem[] = [];
    let pageIndex = 0;
    let cursorY = options.marginTop + options.headerHeightFirstPage;

    rawSystems.forEach((row, systemIndex) => {
        const maxY = options.pageHeight - options.marginBottom;
        if (pageSystems.length > 0 && cursorY + systemHeight > maxY) {
            pages.push({
                pageIndex,
                width: options.pageWidth,
                height: options.pageHeight,
                systems: pageSystems,
            });
            pageIndex += 1;
            pageSystems = [];
            cursorY = options.marginTop;
        }

        const totalDesired = row.reduce((sum, slot) => sum + slot.desiredWidth, 0);
        // On justifie toute la largeur sauf si la derniere ligne est tres courte (< 60%)
        const isLastSystem = systemIndex === rawSystems.length - 1;
        const shouldJustify = !isLastSystem || totalDesired >= contentWidth * 0.6;
        const scale = shouldJustify && totalDesired > 0 ? contentWidth / totalDesired : 1;

        let cursorX = options.marginLeft;
        const measures: MeasureLayoutSlot[] = row.map((slot) => {
            const width = slot.desiredWidth * scale;
            const placed: MeasureLayoutSlot = {
                measureIndex: slot.measureIndex,
                x: cursorX,
                width,
            };
            cursorX += width;
            return placed;
        });

        pageSystems.push({
            systemIndex,
            y: cursorY,
            height: systemHeight,
            staffOffsetsY,
            measures,
        });
        cursorY += systemHeight + options.systemGap;
    });

    if (pageSystems.length > 0) {
        pages.push({
            pageIndex,
            width: options.pageWidth,
            height: options.pageHeight,
            systems: pageSystems,
        });
    }

    return { pages, totalMeasures };
}

// Hit-testing deterministe : priorite aux items (notes/silences), sinon la mesure englobante
export function hitTestRenderedBoxes(
    hitBoxes: readonly RenderedHitBox[],
    x: number,
    y: number,
): RenderedHitBox | null {
    let measureFallback: RenderedHitBox | null = null;

    for (let i = hitBoxes.length - 1; i >= 0; i -= 1) {
        const entry = hitBoxes[i];
        if (!entry) continue;

        const { box } = entry;
        const inside =
            x >= box.x &&
            x <= box.x + box.width &&
            y >= box.y &&
            y <= box.y + box.height;

        if (!inside) continue;

        if (entry.kind === "item") {
            return entry;
        }
        if (!measureFallback) {
            measureFallback = entry;
        }
    }

    return measureFallback;
}