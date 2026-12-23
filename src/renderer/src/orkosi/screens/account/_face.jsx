/** _face.jsx — an agent's face: the picture its owner gave it, or its mascot. */
import { Picture } from '../../kit.jsx';
import { avatarRects, picksOf } from './_faces.js';

export function Face({ agent, size = 32 }) {
  if (agent.face_url) return <Picture src={agent.face_url} size={size} />;
  return (
    <svg className="ac-mascot" viewBox="0 0 16 16" width={size} height={size} shapeRendering="crispEdges" aria-hidden="true">
      {avatarRects(picksOf(agent)).map((r, n) => (
        <rect key={n} x={r.x} y={r.y} width={r.w} height={r.h} fill={r.fill} />
      ))}
    </svg>
  );
}
