// Test stand-ins for `emdash/ui`, whose real components import EmDash's
// virtual modules and so only load inside a configured EmDash site.
export { default as Image } from "./Image.astro";
export { default as EmDashHead, default as EmDashBodyStart, default as EmDashBodyEnd } from "./Empty.astro";
