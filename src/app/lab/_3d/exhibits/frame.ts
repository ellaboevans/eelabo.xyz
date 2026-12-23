import { useEffect, useMemo, useRef } from "react";
import { Matrix4, Quaternion, Vector3 } from "three";
import type { StationId } from "../../_lib/stations";
import { useLab } from "../../_lib/store";
import { FLOOR_Y, getLayout, type Bay } from "../layout";

/**
 * An exhibit's own frame (see bayToWorld): x along the bay, left to right on
 * screen; y up; z towards the visitor. Put the exhibit in a
 * <group position={frame.position} quaternion={frame.quaternion}>.
 */
export interface ExhibitFrame {
  position: Vector3;
  quaternion: Quaternion;
  /** Frame to world. */
  matrix: Matrix4;
  /** Where the station's camera stands, in the frame. */
  viewer: Vector3;
  /** The turn about y that makes something at (x, z) face the viewer. */
  face: (x: number, z: number) => number;
}

export function useExhibitFrame(bay: Bay): ExhibitFrame {
  return useMemo(() => {
    const along = new Vector3(0, 0, bay.side);
    const towards = new Vector3(-bay.side, 0, 0);
    const basis = new Matrix4().makeBasis(along, new Vector3(0, 1, 0), towards);
    const position = new Vector3(bay.center.x, FLOOR_Y, bay.center.z);
    const matrix = basis.clone().setPosition(position);
    const viewer = getLayout().poses[bay.index].position.clone().applyMatrix4(matrix.clone().invert());
    return {
      position,
      quaternion: new Quaternion().setFromRotationMatrix(basis),
      matrix,
      viewer,
      face: (x: number, z: number) => Math.atan2(viewer.x - x, viewer.z - z),
    };
  }, [bay]);
}

/** A closer view, in the exhibit's frame: where the camera stands and what it looks at. */
export interface FrameCloseUp {
  position: [number, number, number];
  target: [number, number, number];
}

/**
 * Asks the camera to walk up to `at` (or back, for null) while this station is
 * the current one. Leaving the station lets the close-up go (the store clears
 * it), and `onLeave` lets the exhibit forget what it was walked up to.
 */
export function useCloseUp(station: StationId, frame: ExhibitFrame, active: boolean, at: FrameCloseUp | null, onLeave: () => void) {
  const key = at ? `${at.position.join()}|${at.target.join()}` : "";
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useEffect(() => {
    const lab = useLab.getState();
    if (active && at) {
      const p = new Vector3(...at.position).applyMatrix4(frame.matrix);
      const t = new Vector3(...at.target).applyMatrix4(frame.matrix);
      lab.setCloseUp({ station, position: [p.x, p.y, p.z], target: [t.x, t.y, t.z] });
    } else if (lab.closeUp?.station === station) {
      lab.setCloseUp(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, key, frame, station]);
  // Walked up to something and then left the station: on return, stand back at the station's view.
  useEffect(() => {
    if (!active && at) leave.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);
}
