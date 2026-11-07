function buildGoldenRatioArt() {
  const PHI = 1.618033988749895;
  const STEP_COUNT = 7;
  const DIRECTIONS = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  let radius = 600;
  let centerX = 0;
  let centerY = 0;

  const squares = [];
  let arcPath = "";

  for (let i = 0; i < STEP_COUNT; i++) {
    const [startXo, startYo] =
      DIRECTIONS[i % 4];
    const [endXo, endYo] =
      DIRECTIONS[(i + 1) % 4];

    const startX =
      centerX + radius * startXo;
    const startY =
      centerY + radius * startYo;
    const endX =
      centerX + radius * endXo;
    const endY =
      centerY + radius * endYo;

    squares.push({
      x: Math.min(startX, endX),
      y: Math.min(startY, endY),
      size: radius,
    });

    arcPath +=
      `${arcPath ? " " : ""}M ${startX.toFixed(1)} ${startY.toFixed(1)} ` +
      `A ${radius.toFixed(1)} ${radius.toFixed(1)} 0 0 1 ${endX.toFixed(1)} ${endY.toFixed(1)}`;

    const nextRadius = radius / PHI;

    centerX +=
      (radius - nextRadius) * endXo;
    centerY +=
      (radius - nextRadius) * endYo;

    radius = nextRadius;
  }

  return { squares, arcPath };
}

const GOLDEN_RATIO_ART =
  buildGoldenRatioArt();

function GoldenRatioArt() {
  const { squares, arcPath } =
    GOLDEN_RATIO_ART;

  return (
    <svg
      className="auth-page__visual-art"
      viewBox="0 0 640 780"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
      focusable="false"
    >
      <g
        transform="translate(100, 472) scale(0.72)"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        vectorEffect="non-scaling-stroke"
      >
        {squares.map((square, index) => (
          <rect
            key={index}
            x={square.x.toFixed(1)}
            y={square.y.toFixed(1)}
            width={square.size.toFixed(1)}
            height={square.size.toFixed(1)}
          />
        ))}

        <path d={arcPath} strokeWidth="1.6" />

        <line
          x1="0"
          y1="-600"
          x2={(squares[1].x + squares[1].size).toFixed(1)}
          y2={(squares[2].y + squares[2].size).toFixed(1)}
        />
      </g>
    </svg>
  );
}

function AuthVisual({ variant, children }) {
  return (
    <section className="auth-page__visual">
      <GoldenRatioArt />

      <div
        className={`auth-page__visual-content${
          variant
            ? ` auth-page__visual-content--${variant}`
            : ""
        }`}
      >
        {children}
      </div>
    </section>
  );
}

export default AuthVisual;
