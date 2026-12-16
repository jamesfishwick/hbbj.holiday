import { useEffect, useState } from 'react';
import { Circle, Dots, Triangle, Zigzag } from './MemphisShape';

const shapes = [Circle, Triangle, Dots, Zigzag];
const colors = ['text-teal', 'text-light-blue', 'text-yellow-300', 'text-pink-400'];
const sizes = [24, 38, 54, 82, 116, 32, 68, 44, 96];

export default function MemphisMargins() {
  const [generation, setGeneration] = useState(0);
  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const timer = window.setInterval(() => {
      if (!motion.matches && document.visibilityState === 'visible') {
        setGeneration((value) => value + 1);
      }
    }, 60000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
      {Array.from({ length: 80 }, (_, index) => {
        const seed = (index * 37 + generation * 17) % 101;
        const Shape = shapes[(index + generation) % shapes.length];
        const size = sizes[(index * 5 + generation * 2) % sizes.length];
        const column = index % 10;
        const center = column >= 3 && column <= 6;
        const color = colors[(index * 3 + generation) % colors.length];
        return (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed decorative slots never reorder
            key={`margin-${index}`}
            className={`absolute ${color} transition-all duration-1000 motion-reduce:transition-none`}
            style={{
              top: `${Math.floor(index / 10) * 10 + (seed % 9)}%`,
              left: `${column * 9.5 + (seed % 8)}%`,
              opacity: center ? 0.1 + (seed % 10) / 100 : 0.45 + (seed % 35) / 100,
              transform: `rotate(${seed * 3.6}deg)`,
            }}
          >
            <Shape size={size} width={size + 8} strokeWidth={Math.max(2, size / 20)} />
          </div>
        );
      })}
    </div>
  );
}
