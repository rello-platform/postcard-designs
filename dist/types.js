/**
 * Types for the postcard design catalogue (RE-36 §4.1).
 *
 * Units are PDF points (1/72 in). Every rect is placed on the TRIM (9 x 6 in = 648 x 432 pt), origin at the trim's
 * top-left corner, y growing downward. A layer with `bleed: true` has each edge that lies on the trim edge extended out to
 * the bleed edge when drawn (tokens.geometry.bleed); its rect itself stays inside the trim.
 */
export {};
