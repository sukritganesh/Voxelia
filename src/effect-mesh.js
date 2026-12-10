// Reuse the actor triangle batch and scratch corners for the small voxel effects.
export function effectBox(mesh, eye, x, y, z, width, height, depth, color) {
  for (let i = 0; i < 8; i++) {
    mesh.corners[i * 3] = x + (i & 1 ? 0.5 : -0.5) * width;
    mesh.corners[i * 3 + 1] = y + (i & 2 ? 0.5 : -0.5) * height;
    mesh.corners[i * 3 + 2] = z + (i & 4 ? 0.5 : -0.5) * depth;
  }
  mesh.face(mesh.corners, eye[0] > x ? [1, 3, 7, 5] : [4, 6, 2, 0], color, 0.85);
  mesh.face(mesh.corners, eye[1] > y ? [6, 7, 3, 2] : [0, 1, 5, 4], color, 1);
  mesh.face(mesh.corners, eye[2] > z ? [5, 7, 6, 4] : [0, 2, 3, 1], color, 0.94);
}
