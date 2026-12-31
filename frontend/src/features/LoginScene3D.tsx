import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import { Sprout, TrendingUp } from "lucide-react";

const layers = [
  { id: "base", z: 0, dx: -20, dy: 32, className: "slab-base" },
  { id: "mid-a", z: 30, dx: -7, dy: 11, className: "slab-mid-a" },
  { id: "mid-b", z: 60, dx: 7, dy: -10, className: "slab-mid-b" },
  { id: "top", z: 90, dx: 20, dy: -30, className: "slab-top" },
];

export function LoginScene3D() {
  const reduceMotion = useReducedMotion();
  const pointerX = useMotionValue(0);
  const pointerY = useMotionValue(0);

  const smoothX = useSpring(pointerX, {
    stiffness: 110,
    damping: 20,
    mass: 0.9,
  });
  const smoothY = useSpring(pointerY, {
    stiffness: 110,
    damping: 20,
    mass: 0.9,
  });

  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-34, -8]);
  const rotateX = useTransform(smoothY, [-0.5, 0.5], [40, 18]);
  const orbShiftX = useTransform(smoothX, [-0.5, 0.5], [-18, 18]);
  const orbShiftY = useTransform(smoothY, [-0.5, 0.5], [-14, 14]);

  function handleMove(event: React.PointerEvent<HTMLDivElement>) {
    if (reduceMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width - 0.5;
    const y = (event.clientY - rect.top) / rect.height - 0.5;
    pointerX.set(Math.max(-0.5, Math.min(0.5, x)));
    pointerY.set(Math.max(-0.5, Math.min(0.5, y)));
  }

  function handleLeave() {
    pointerX.set(0);
    pointerY.set(0);
  }

  return (
    <div
      className="scene-3d"
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      aria-hidden="true"
    >
      <div className="scene-floor-shadow" />
      <motion.div
        className="scene-rig"
        style={
          reduceMotion
            ? { transform: "rotateX(29deg) rotateY(-21deg) rotateZ(-4deg)" }
            : {
                rotateX,
                rotateY,
                rotateZ: -4,
              }
        }
      >
        {layers.map((layer, index) => (
          <div
            key={layer.id}
            className="glass-slab-anchor"
            style={{
              transform: `translate3d(${layer.dx}px, ${layer.dy}px, ${layer.z}px)`,
            }}
          >
            <motion.div
              className={`glass-slab ${layer.className}`}
              initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{
                duration: 0.7,
                delay: 0.08 * index,
                ease: [0.22, 1, 0.36, 1],
              }}
            >
              <svg viewBox="0 0 380 236" fill="none" className="slab-contours">
                {index === 0 && (
                  <>
                    <g stroke="currentColor" strokeWidth="0.7" opacity="0.16">
                      <line x1="0" y1="59" x2="380" y2="59" />
                      <line x1="0" y1="118" x2="380" y2="118" />
                      <line x1="0" y1="177" x2="380" y2="177" />
                      <line x1="95" y1="0" x2="95" y2="236" />
                      <line x1="190" y1="0" x2="190" y2="236" />
                      <line x1="285" y1="0" x2="285" y2="236" />
                    </g>
                    <path
                      d="M10 184C78 142 138 206 218 160C282 124 326 152 372 108"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      opacity="0.48"
                    />
                    <path
                      d="M0 132C64 92 146 156 226 108C288 72 336 92 380 56"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      opacity="0.34"
                    />
                    <path
                      d="M22 78C92 38 176 102 256 54C306 26 346 40 378 16"
                      stroke="currentColor"
                      strokeWidth="1"
                      opacity="0.24"
                    />
                  </>
                )}
                {index === 1 && (
                  <>
                    <polygon
                      points="30,44 150,28 176,102 48,118"
                      fill="currentColor"
                      fillOpacity="0.06"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      opacity="0.54"
                    />
                    <polygon
                      points="188,30 338,44 352,118 198,108"
                      fill="currentColor"
                      fillOpacity="0.08"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      opacity="0.48"
                    />
                    <polygon
                      points="46,134 214,126 202,204 34,194"
                      fill="currentColor"
                      fillOpacity="0.05"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      opacity="0.42"
                    />
                    <polygon
                      points="228,128 348,136 334,204 216,200"
                      fill="currentColor"
                      fillOpacity="0.1"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      opacity="0.5"
                    />
                    <path
                      d="M112 72 L196 158 M268 74 L214 158"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      strokeDasharray="4 4"
                      opacity="0.44"
                    />
                    <circle
                      cx="112"
                      cy="72"
                      r="3.5"
                      fill="currentColor"
                      opacity="0.65"
                    />
                    <circle
                      cx="268"
                      cy="74"
                      r="3.5"
                      fill="currentColor"
                      opacity="0.65"
                    />
                    <circle
                      cx="214"
                      cy="158"
                      r="3.5"
                      fill="currentColor"
                      opacity="0.65"
                    />
                  </>
                )}
                {index === 2 && (
                  <>
                    <g fill="currentColor" opacity="0.22">
                      <rect x="34" y="156" width="14" height="44" rx="4" />
                      <rect x="58" y="138" width="14" height="62" rx="4" />
                      <rect x="82" y="118" width="14" height="82" rx="4" />
                      <rect x="106" y="144" width="14" height="56" rx="4" />
                      <rect x="130" y="102" width="14" height="98" rx="4" />
                      <rect x="154" y="128" width="14" height="72" rx="4" />
                      <rect x="178" y="96" width="14" height="104" rx="4" />
                    </g>
                    <path
                      d="M28 118C74 88 112 132 162 94C212 56 260 112 314 70C334 54 348 48 358 46"
                      stroke="currentColor"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      opacity="0.7"
                    />
                    <line
                      x1="28"
                      y1="202"
                      x2="352"
                      y2="202"
                      stroke="currentColor"
                      strokeWidth="1"
                      opacity="0.3"
                    />
                    <circle
                      cx="88"
                      cy="202"
                      r="4"
                      fill="currentColor"
                      opacity="0.62"
                    />
                    <circle
                      cx="176"
                      cy="202"
                      r="4"
                      fill="currentColor"
                      opacity="0.72"
                    />
                    <circle
                      cx="264"
                      cy="202"
                      r="4"
                      fill="currentColor"
                      opacity="0.82"
                    />
                    <circle
                      cx="340"
                      cy="202"
                      r="4"
                      fill="currentColor"
                      opacity="0.92"
                    />
                  </>
                )}
                {index === 3 && (
                  <>
                    <path
                      d="M188 112C228 66 280 56 346 28L346 82C280 108 232 114 188 112Z"
                      fill="currentColor"
                      fillOpacity="0.16"
                    />
                    <path
                      d="M34 182C86 150 132 160 188 112C228 66 280 56 346 28"
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                      opacity="0.45"
                    />
                    <path
                      d="M34 182C86 150 132 160 188 112C232 114 280 108 346 82"
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                      opacity="0.4"
                    />
                    <path
                      d="M34 182C86 150 132 160 188 112C230 88 282 82 346 54"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      opacity="0.95"
                    />
                    <line
                      x1="188"
                      y1="32"
                      x2="188"
                      y2="206"
                      stroke="currentColor"
                      strokeWidth="1"
                      strokeDasharray="3 4"
                      opacity="0.38"
                    />
                    <circle cx="188" cy="112" r="5" fill="currentColor" />
                    <motion.circle
                      cx="188"
                      cy="112"
                      r="13"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      opacity="0.52"
                      animate={
                        reduceMotion
                          ? undefined
                          : { scale: [1, 1.38, 1], opacity: [0.58, 0.14, 0.58] }
                      }
                      transition={{
                        duration: 2.8,
                        repeat: Infinity,
                        ease: "easeInOut",
                      }}
                      style={{ transformOrigin: "188px 112px" }}
                    />
                    <circle
                      cx="346"
                      cy="54"
                      r="4.5"
                      fill="currentColor"
                      opacity="0.92"
                    />
                  </>
                )}
              </svg>
            </motion.div>
          </div>
        ))}

        <motion.div
          className="glass-orb orb-primary"
          style={
            reduceMotion
              ? { transform: "translateZ(106px)" }
              : {
                  x: orbShiftX,
                  y: orbShiftY,
                  z: 106,
                }
          }
        />
        <motion.div
          className="glass-orb orb-secondary"
          style={
            reduceMotion
              ? { transform: "translateZ(62px)" }
              : {
                  x: orbShiftY,
                  y: orbShiftX,
                  z: 62,
                }
          }
        />
        <div className="glass-orb orb-tiny" />

        <div className="scene-chip chip-primary">
          <Sprout size={15} />
          <div>
            <strong>Multi-Crop Platform</strong>
            <span>Chili · Rice · Cassava · Maize · Mango</span>
          </div>
        </div>

        <div className="scene-chip chip-secondary">
          <TrendingUp size={15} />
          <div>
            <strong>AI Yield Forecasting</strong>
            <span>Pre-Season &amp; In-Season</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
