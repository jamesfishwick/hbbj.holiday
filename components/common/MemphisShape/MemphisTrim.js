import { Circle, Dots, Triangle, Zigzag } from './MemphisShape';

const shapes = [Circle, Triangle, Zigzag, Dots];
const colors = ['text-pink-400', 'text-yellow-300', 'text-teal', 'text-light-blue'];

export default function MemphisTrim({ variant = 0 }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 8 }, (_, index) => {
        const Shape = shapes[(index + variant) % shapes.length];
        return (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: fixed decorative positions
            key={index}
            className={`absolute ${colors[(index + variant) % colors.length]}`}
            style={{
              top: `${index % 2 === 0 ? 4 : 84}%`,
              left: `${4 + index * 13}%`,
              transform: `rotate(${((index * 37 + variant * 19) % 70) - 35}deg)`,
              opacity: index % 3 === 0 ? 0.95 : 0.75,
            }}
          >
            <Shape
              size={index % 3 === 0 ? 34 : 22}
              width={36}
              height={14}
              strokeWidth={3}
              dotSize={6}
            />
          </span>
        );
      })}
    </div>
  );
}
