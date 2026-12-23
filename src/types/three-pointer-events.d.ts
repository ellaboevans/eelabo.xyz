/**
 * @pmndrs/pointer-events (behind @react-three/xr and @react-three/uikit) adds
 * pointer-capture methods to three.js's Object3D with `declare module "three"`.
 * With @types/three 0.182, "three" is only `export * from "../src/Three.js"`, so
 * that augmentation reaches the name "three" exports but not the class that
 * Group, Mesh and the rest extend: passing a Group where an Object3D is expected
 * then fails to type-check. Declaring the same required members on the class's
 * own module makes every subclass carry them. Types only; nothing at runtime.
 */
import "three/src/core/Object3D.js";

declare module "three/src/core/Object3D.js" {
  interface Object3D {
    setPointerCapture(pointerId: number): void;
    releasePointerCapture(pointerId: number): void;
    hasPointerCapture(pointerId: number): boolean;
  }
}
