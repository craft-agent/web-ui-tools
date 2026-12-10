/** A color as a result gives it: `hex` is "#rrggbb" in lowercase, `alpha` is 0 to 255. */
export interface Color {
  readonly hex: string
  readonly alpha: number
}

/** A rectangle of pixels from the image's top left. */
export interface Box {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

/** The distances of a box to the four edges of the image. */
export interface Margins {
  readonly left: number
  readonly top: number
  readonly right: number
  readonly bottom: number
}

/** A box's middle against the image's, in pixels: half the difference of two opposite margins. */
export interface Offset {
  readonly x: number
  readonly y: number
}

/** A color with how many pixels have exactly it. */
export interface CountedColor extends Color {
  readonly pixels: number
}

/** A color with how many pixels have exactly it, and their share of the image. */
export interface SharedColor extends CountedColor {
  readonly share: number
}

/** A corner pixel's color, and whether that pixel is no foreground. */
export interface Corner extends Color {
  readonly background: boolean
}

/** The foreground as a whole, or one region of it. */
export interface Part {
  readonly pixels: number
  /** Of the image's pixels, to six significant digits. */
  readonly share: number
  /** Null only for a foreground of 0 pixels. */
  readonly box: Box | null
  readonly margins: Margins | null
  readonly offset: Offset | null
  /** The part's most common color. */
  readonly color: CountedColor | null
  /** That color's contrast against the background, to six significant digits. */
  readonly contrast: number | null
  /** Present only when a minimum contrast was given and a ratio exists. */
  readonly contrast_holds?: boolean
  /** Present only when a center tolerance was given and a box exists. */
  readonly centered?: boolean
}

/** How a measure was made, as a result states it. */
export interface Sampling {
  readonly pixels: "all"
  readonly tolerance: number
  readonly gap: number
  readonly min_contrast?: number
  readonly center_tolerance?: number
}

/** The lowest and highest alpha over all pixels, and how many pixels are not opaque. */
export interface AlphaRange {
  readonly min: number
  readonly max: number
  readonly not_opaque: number
}

/** A ratio that was not given. */
export interface NotRun {
  readonly measure: "contrast"
  readonly reason: "not_opaque"
  readonly count: number
}

/** What an image's pixels hold, with every pixel read. */
export interface Measures {
  readonly sampling: Sampling
  readonly colors: readonly SharedColor[]
  readonly background: SharedColor
  readonly corners: {
    readonly top_left: Corner
    readonly top_right: Corner
    readonly bottom_left: Corner
    readonly bottom_right: Corner
  }
  readonly foreground: Part
  readonly regions: readonly Part[]
  readonly alpha: AlphaRange
  readonly counts: {
    readonly pixels: number
    readonly colors: number
    readonly foreground: number
    readonly regions: number
  }
  readonly not_run: readonly NotRun[]
  readonly cut?: { readonly regions: number }
}
