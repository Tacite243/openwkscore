import type { EntityId, Score } from "@/domain";
import type { LayoutPage } from "@/presentation/layout/layout-engine";

export interface BoundingBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface RenderedHitBox {
  readonly kind: "item" | "measure";
  readonly partId: EntityId;
  readonly staffId: EntityId;
  readonly measureIndex: number;
  readonly voiceNumber?: number;
  readonly itemId?: EntityId;
  readonly itemIndex?: number;
  readonly box: BoundingBox;
}

export interface RenderPageInput {
  readonly score: Score;
  readonly page: LayoutPage;
  readonly zoom: number;
  readonly selectedItemId?: EntityId;
  readonly playingItemIds?: readonly EntityId[];
}

export interface RenderResult {
  readonly width: number;
  readonly height: number;
  readonly hitBoxes: readonly RenderedHitBox[];
}

export interface NotationRenderer {
  renderPage(container: HTMLElement, input: RenderPageInput): Promise<RenderResult>;
  hitTest(x: number, y: number): RenderedHitBox | null;
  dispose(): void;
}