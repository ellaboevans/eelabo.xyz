"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { SHADOW } from "./theme";
import {
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshDepthMaterial,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  WebGLRenderTarget,
} from "three";
import { HorizontalBlurShader } from "three/examples/jsm/shaders/HorizontalBlurShader.js";
import { VerticalBlurShader } from "three/examples/jsm/shaders/VerticalBlurShader.js";

/**
 * A contact shadow, baked once. It follows drei's <ContactShadows> (MIT): render
 * what's just above a plane from underneath, darker the closer it is, then blur.
 *
 * Why not drei's own: its blur passes draw a plane that never joins the scene,
 * so it always sits at the world origin. That works when the shadow is at the
 * origin and below it, as in drei's examples, but this lab's shadows sit along
 * the gallery and above y = 0, where that plane falls behind the shadow camera
 * and every blur pass clears the shadow away. Here the blur plane is placed in
 * front of the camera.
 *
 * Only faces pointing down at the plane register, which is why the building
 * stands 1 cm proud of its floors (see GAP in layout.ts).
 */
export function ContactShadow({
  position,
  width,
  height,
  resolution = 512,
  far = 1.5,
  blur = 3,
  opacity = 0.6,
  color = SHADOW,
}: {
  position: [number, number, number];
  width: number;
  height: number;
  resolution?: number;
  /** How far above the plane things still cast a shadow. */
  far?: number;
  blur?: number;
  opacity?: number;
  color?: string;
}) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const invalidate = useThree((s) => s.invalidate);
  const mesh = useRef<Mesh>(null);
  const baked = useRef(false);
  const [x, y, z] = position;

  const parts = useMemo(() => {
    const target = new WebGLRenderTarget(resolution, resolution);
    const scratch = new WebGLRenderTarget(resolution, resolution);
    target.texture.generateMipmaps = scratch.texture.generateMipmaps = false;

    // Looks straight up from the plane; image right is +x, image up is +z.
    const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 0, far);
    camera.position.set(x, y, z);
    camera.rotation.set(Math.PI / 2, 0, 0);
    camera.updateMatrixWorld();

    const depth = new MeshDepthMaterial();
    depth.depthTest = depth.depthWrite = false;
    depth.onBeforeCompile = (shader) => {
      shader.uniforms.ucolor = { value: new Color(color) };
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform vec3 ucolor;\nvoid main() {")
        .replace("vec4( vec3( 1.0 - fragCoordZ ), opacity );", "vec4( ucolor * fragCoordZ * 2.0, 1.0 - fragCoordZ );");
    };

    const hBlur = new ShaderMaterial(HorizontalBlurShader);
    const vBlur = new ShaderMaterial(VerticalBlurShader);
    hBlur.depthTest = vBlur.depthTest = false;
    // Facing down at the camera, halfway into its range.
    const blurPlane = new Mesh(new PlaneGeometry(width, height).rotateX(Math.PI / 2));
    blurPlane.position.set(x, y + far / 2, z);
    blurPlane.updateMatrixWorld();

    // The visible shadow: a floor plane facing up, its v running towards +z like the camera image.
    const geometry = new PlaneGeometry(width, height).rotateX(-Math.PI / 2);
    const uv = geometry.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    const material = new MeshBasicMaterial({ map: target.texture, transparent: true, opacity, depthWrite: false });

    return { target, scratch, camera, depth, hBlur, vBlur, blurPlane, geometry, material };
  }, [resolution, width, height, far, color, opacity, x, y, z]);

  useEffect(
    () => () => {
      const { target, scratch, depth, hBlur, vBlur, blurPlane, geometry, material } = parts;
      [target, scratch, depth, hBlur, vBlur, blurPlane.geometry, geometry, material].forEach((d) => d.dispose());
    },
    [parts],
  );

  // A new set of parts (a new tier's resolution) needs a new bake.
  useEffect(() => {
    baked.current = false;
    invalidate();
  }, [parts, invalidate]);

  useFrame(() => {
    if (baked.current || !mesh.current) return;
    baked.current = true;
    const { target, scratch, camera, depth, hBlur, vBlur, blurPlane } = parts;

    const background = scene.background;
    const override = scene.overrideMaterial;
    const clearColor = gl.getClearColor(new Color());
    const clearAlpha = gl.getClearAlpha();
    mesh.current.visible = false;
    scene.background = null;
    scene.overrideMaterial = depth;
    gl.setClearColor(0x000000, 0);

    gl.setRenderTarget(target);
    gl.clear();
    gl.render(scene, camera);

    const pass = (amount: number) => {
      blurPlane.material = hBlur;
      hBlur.uniforms.tDiffuse.value = target.texture;
      hBlur.uniforms.h.value = amount / 256;
      gl.setRenderTarget(scratch);
      gl.clear();
      gl.render(blurPlane, camera);
      blurPlane.material = vBlur;
      vBlur.uniforms.tDiffuse.value = scratch.texture;
      vBlur.uniforms.v.value = amount / 256;
      gl.setRenderTarget(target);
      gl.clear();
      gl.render(blurPlane, camera);
    };
    pass(blur);
    pass(blur * 0.4);

    gl.setRenderTarget(null);
    gl.setClearColor(clearColor, clearAlpha);
    scene.overrideMaterial = override;
    scene.background = background;
    mesh.current.visible = true;
  });

  return <mesh ref={mesh} geometry={parts.geometry} material={parts.material} position={position} />;
}
