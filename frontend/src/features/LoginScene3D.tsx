import {
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import { MapPin } from "lucide-react";

const layers = [
  { id: "base", z: 0, dx: -18, dy: 28, className: "slab-base" },
  { id: "mid-a", z: 24, dx: -6, dy: 10, className: "slab-mid-a" },
  { id: "mid-b", z: 48, dx: 6, dy: -8, className: "slab-mid-b" },
  { id: "top", z: 72, dx: 18, dy: -26, className: "slab-top" },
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
  const orbShiftX = useTransform(smoothX, [-0.5, 0.5], [-16, 16]);
  const orbShiftY = useTransform(smoothY, [-0.5, 0.5], [-12, 12]);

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
              <svg viewBox="0 0 320 200" fill="none" className="slab-contours">
                {index === 0 && (
                  <>
                    <path
                      d="M12 152C68 118 116 172 184 134C238 104 274 128 310 92"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      opacity="0.45"
                    />
                    <path
                      d="M0 112C54 78 124 132 190 92C242 60 282 78 320 48"
                      stroke="currentColor"
                      strokeWidth="1.1"
                      opacity="0.32"
                    />
                    <path
                      d="M18 68C76 34 148 88 216 48C258 24 290 36 318 16"
                      stroke="currentColor"
                      strokeWidth="1"
                      opacity="0.24"
                    />
                  </>
                )}
                {index === 1 && (
                  <>
                    <path
                      d="M18 140C84 96 154 152 222 104C266 74 288 86 310 64"
                      stroke="currentColor"
                      strokeWidth="1.35"
                      opacity="0.58"
                    />
                    <path
                      d="M36 90C96 54 162 108 232 62C264 40 288 48 308 30"
                      stroke="currentColor"
                      strokeWidth="1.1"
                      opacity="0.4"
                    />
                  </>
                )}
                {index === 2 && (
                  <>
                    <rect
                      x="26"
                      y="30"
                      width="124"
                      height="64"
                      rx="14"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      opacity="0.42"
                    />
                    <rect
                      x="166"
                      y="30"
                      width="128"
                      height="64"
                      rx="14"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      opacity="0.32"
                    />
                    <rect
                      x="26"
                      y="108"
                      width="268"
                      height="62"
                      rx="14"
                      stroke="currentColor"
                      strokeWidth="1.1"
                      opacity="0.28"
                    />
                    <path
                      d="M44 150C92 126 122 142 162 120C204 98 238 134 276 112"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      opacity="0.72"
                    />
                  </>
                )}
                {index === 3 && (
                  <>
                    <path
                      d="M32 138C74 114 108 132 148 96C184 64 226 84 282 42"
                      stroke="currentColor"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                      opacity="0.92"
                    />
                    <circle cx="148" cy="96" r="4.5" fill="currentColor" />
                    <circle
                      cx="148"
                      cy="96"
                      r="11"
                      stroke="currentColor"
                      strokeWidth="1.2"
                      opacity="0.45"
                    />
                    <circle
                      cx="282"
                      cy="42"
                      r="4"
                      fill="currentColor"
                      opacity="0.88"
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
              ? { transform: "translateZ(96px)" }
              : {
                  x: orbShiftX,
                  y: orbShiftY,
                  z: 96,
                }
          }
        />
        <motion.div
          className="glass-orb orb-secondary"
          style={
            reduceMotion
              ? { transform: "translateZ(56px)" }
              : {
                  x: orbShiftY,
                  y: orbShiftX,
                  z: 56,
                }
          }
        />
        <div className="glass-orb orb-tiny" />

        <div className="scene-chip">
          <MapPin size={13} />
          <div>
            <strong>Red Sky 86 F1</strong>
            <span>12.53°N · 103.92°E</span>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
