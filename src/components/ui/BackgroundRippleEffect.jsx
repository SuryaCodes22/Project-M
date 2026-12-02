import React from "react";
import clsx from "clsx";

export function BackgroundRippleEffect({ className }) {
  // Use a 40x40 grid with larger cells to cover the screen efficiently
  const rows = new Array(40).fill(1);
  const cols = new Array(40).fill(1);
  
  // Project-M specific brand colors (blues, cyans)
  const colors = [
    "#0ea5e9", // primary cyan
    "#38bdf8", // light cyan
    "#0284c7", // dark blue
    "#0369a1", // deeper blue
    "#7dd3fc", // very light cyan
  ];
  
  const getRandomColor = () => {
    return colors[Math.floor(Math.random() * colors.length)];
  };

  return (
    <div
      style={{
        WebkitMaskImage: "radial-gradient(circle at center, black 10%, transparent 80%)",
        maskImage: "radial-gradient(circle at center, black 10%, transparent 80%)",
      }}
      className={clsx(
        "absolute inset-0 w-full h-full overflow-hidden z-0",
        className
      )}
    >
      {/* 
        Native CSS for buttery-smooth hover transitions without dropping frames.
        This fixes the "not every grid is lighting up" issue.
      */}
      <style>
        {`
          .ripple-cell {
            background-color: transparent;
            transition: background-color 2.5s ease-out;
          }
          .ripple-cell:hover {
            background-color: var(--hover-color);
            transition: background-color 0.05s ease-in;
          }
        `}
      </style>

      {/* Skewed Isometric Container */}
      <div
        style={{
          transform: `translate(-40%,-60%) skewX(-48deg) skewY(14deg) scale(0.675) rotate(0deg) translateZ(0)`,
        }}
        className={clsx(
          "absolute left-1/4 p-4 -top-1/4 flex w-full h-full z-0"
        )}
      >
        {rows.map((_, i) => (
          <div
            key={`row` + i}
            className="w-32 h-16 border-l border-[#3e4850]/70 relative pointer-events-none shrink-0"
          >
            {cols.map((_, j) => (
              <div
                style={{ "--hover-color": getRandomColor() }}
                key={`col` + j}
                className="ripple-cell w-32 h-16 border-r border-t border-[#3e4850]/70 relative pointer-events-auto shrink-0"
              >
                {/* Decorative plus icons at intersections */}
                {j % 2 === 0 && i % 2 === 0 ? (
                  <svg
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    strokeWidth="1.5"
                    stroke="currentColor"
                    className="absolute h-6 w-10 -top-[14px] -left-[22px] text-[#3e4850]/70 stroke-[1px] pointer-events-none"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 6v12m-3-2.818l.879.659c1.171.879 3.07.879 4.242 0 1.172-.879 1.172-2.303 0-3.182C13.536 12.219 12.768 12 12 12c-.725 0-1.45-.22-2.003-.659-1.106-.879-1.106-2.303 0-3.182s2.9-.879 4.006 0l.415.33M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                ) : null}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
