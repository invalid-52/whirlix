import { forwardRef } from 'react'
import { RIM_THICKNESSES } from '../../data/themes.js'
import {
  CHASSIS_CENTER,
  CHASSIS_VIEWBOX,
  ROTOR_RADIUS,
  polarToCartesian,
  truncateLabel,
} from '../../utils/wheelMath.js'

/**
 * Precision-engineered Orbit Wheel SVG instrument (supports up to 64 active wedges).
 * Combines the fixed Kinetic Orbit chassis, pointer, and center hub with live data-driven wedges.
 */
export const OrbitWheel = forwardRef(function OrbitWheel(
  {
    wedges,
    rotation,
    animateTransition,
    durationMs,
    spinState,
    winningIndex,
    rimStyle = 'precision',
    rimThickness = 'standard',
    pointerStyle = 'orbit',
    hubStyle = 'original',
    pointerTickActive = false,
    isEmpty = false,
    singleOption = false,
    allZeroWeights = false,
    onRotorTransitionEnd,
  },
  rotorRef,
) {
  const totalWedges = wedges.length
  const showIndexMode = totalWedges > 18
  const isSettledOrRevealing = spinState === 'revealing' || spinState === 'settled'

  const thicknessObj = RIM_THICKNESSES.find((r) => r.id === rimThickness) || RIM_THICKNESSES[1]

  const ticks = []
  for (let i = 0; i < 60; i += 1) {
    const angle = i * 6
    const isMajor = i % 5 === 0
    const innerR = isMajor ? 238.5 : 244.5
    const outerR = 255
    const p1 = polarToCartesian(CHASSIS_CENTER, CHASSIS_CENTER, innerR, angle)
    const p2 = polarToCartesian(CHASSIS_CENTER, CHASSIS_CENTER, outerR, angle)
    ticks.push({ i, isMajor, x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y })
  }

  return (
    <div className="orbit-stage">
      <div className="orbit-instrument-shell">
        <svg
          className="orbit-svg"
          viewBox={`0 0 ${CHASSIS_VIEWBOX} ${CHASSIS_VIEWBOX}`}
          role="img"
          aria-label={
            isEmpty
              ? 'Decision wheel with no eligible options'
              : `Kinetic Orbit wheel with ${totalWedges} eligible ${totalWedges === 1 ? 'choice' : 'choices'}`
          }
        >
          <defs>
            <radialGradient id="whirlix-ambient" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="var(--accent-secondary)" stopOpacity="0.14" />
              <stop offset="70%" stopColor="var(--bg-surface)" stopOpacity="0.04" />
              <stop offset="100%" stopColor="var(--bg-base)" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="whirlix-rim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={rimStyle === 'champagne' ? '#F3DFC1' : '#E2F7DE'} />
              <stop offset="35%" stopColor={rimStyle === 'champagne' ? '#7E6542' : '#425F59'} />
              <stop offset="70%" stopColor={rimStyle === 'champagne' ? '#D6B585' : '#B8E3BB'} />
              <stop offset="100%" stopColor={rimStyle === 'champagne' ? '#3B2F1D' : '#1D3932'} />
            </linearGradient>
            <linearGradient id="whirlix-metal" x1="0" y1="0" x2="0.8" y2="1">
              <stop offset="0%" stopColor="#273F3B" />
              <stop offset="50%" stopColor="#101D1D" />
              <stop offset="100%" stopColor="#304D43" />
            </linearGradient>
            <filter id="whirlix-winner-glow" x="-15%" y="-15%" width="130%" height="130%">
              <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="var(--accent-primary)" floodOpacity="0.55" />
            </filter>
          </defs>

          <circle cx={CHASSIS_CENTER} cy={CHASSIS_CENTER} r="306" fill="url(#whirlix-ambient)" />
          <circle cx={CHASSIS_CENTER} cy={CHASSIS_CENTER} r="295" fill="none" stroke="var(--accent-secondary)" strokeOpacity="0.18" strokeWidth="1" />
          <circle cx={CHASSIS_CENTER} cy={CHASSIS_CENTER} r="280" fill="none" stroke="var(--accent-secondary)" strokeOpacity="0.14" strokeWidth="1" />
          <circle cx={CHASSIS_CENTER} cy={CHASSIS_CENTER} r="270" fill="none" stroke="var(--accent-secondary)" strokeOpacity="0.32" strokeWidth="1" />

          {isEmpty ? (
            <g>
              <circle
                cx={CHASSIS_CENTER}
                cy={CHASSIS_CENTER}
                r={ROTOR_RADIUS}
                fill="var(--bg-surface)"
                fillOpacity="0.7"
                stroke="var(--border-default)"
                strokeWidth="2"
                strokeDasharray="6 8"
              />
              <text x={CHASSIS_CENTER} y={CHASSIS_CENTER - 92} textAnchor="middle" className="wheel-empty-svg-title">
                {allZeroWeights ? 'All weights are zero' : 'No eligible choices'}
              </text>
              <text x={CHASSIS_CENTER} y={CHASSIS_CENTER - 68} textAnchor="middle" className="wheel-empty-svg-sub">
                {allZeroWeights
                  ? 'Set positive weights or switch to Equal mode'
                  : 'Enable or add at least 2 options to spin'}
              </text>
            </g>
          ) : (
            <g
              ref={rotorRef}
              className={`wheel-rotor${spinState === 'spinning' ? ' is-spinning' : ''}`}
              style={{
                transform: `rotate(${rotation}deg)`,
                transformOrigin: `${CHASSIS_CENTER}px ${CHASSIS_CENTER}px`,
                transition:
                  animateTransition && durationMs > 0
                    ? `transform ${durationMs}ms cubic-bezier(0.14, 0.85, 0.24, 1)`
                    : 'none',
              }}
              onTransitionEnd={onRotorTransitionEnd}
            >
              {wedges.map((wedge) => {
                const isWinner = isSettledOrRevealing && winningIndex === wedge.index
                const isDimmed = isSettledOrRevealing && winningIndex !== null && winningIndex !== wedge.index
                const labelRadius =
                  totalWedges <= 2 ? ROTOR_RADIUS * 0.56 : showIndexMode ? ROTOR_RADIUS * 0.8 : ROTOR_RADIUS * 0.63
                const labelPos = polarToCartesian(CHASSIS_CENTER, CHASSIS_CENTER, labelRadius, wedge.midAngle)
                const radialTilt = wedge.midAngle > 180 ? wedge.midAngle + 90 : wedge.midAngle - 90
                const useRadialOrientation = totalWedges > 8 || wedge.spanAngle < 34

                const maxChars = totalWedges <= 4 ? 18 : totalWedges <= 8 ? 14 : totalWedges <= 14 ? 11 : 8
                const rawDisplay = wedge.option.emoji ? `${wedge.option.emoji} ${wedge.option.text}` : wedge.option.text
                const textToShow =
                  showIndexMode || wedge.spanAngle < 10
                    ? String(wedge.index + 1)
                    : truncateLabel(rawDisplay, maxChars)

                const fontSize =
                  showIndexMode || wedge.spanAngle < 10
                    ? totalWedges > 42
                      ? 9
                      : 10.5
                    : totalWedges <= 6
                    ? 15
                    : totalWedges <= 10
                    ? 13.5
                    : 12

                return (
                  <g
                    key={wedge.option.id}
                    className={`wheel-wedge${isWinner ? ' is-winner' : ''}${isDimmed ? ' is-dimmed' : ''}`}
                    filter={isWinner ? 'url(#whirlix-winner-glow)' : undefined}
                  >
                    <title>
                      {`${wedge.option.emoji ? `${wedge.option.emoji} ` : ''}${wedge.option.text} (${(
                        wedge.probability * 100
                      ).toFixed(1)}%)`}
                    </title>
                    <path
                      d={wedge.path}
                      fill={wedge.fill}
                      stroke={isWinner ? 'var(--accent-primary)' : 'rgba(8, 15, 19, 0.55)'}
                      strokeWidth={isWinner ? '3' : totalWedges > 36 ? '0.9' : '1.4'}
                    />
                    {wedge.spanAngle >= 4 && (
                      <text
                        x={labelPos.x}
                        y={labelPos.y}
                        fill={wedge.textColor}
                        fontSize={fontSize}
                        fontWeight="700"
                        textAnchor="middle"
                        dominantBaseline="central"
                        direction="auto"
                        className="wheel-wedge-label"
                        transform={
                          useRadialOrientation
                            ? `rotate(${radialTilt} ${labelPos.x} ${labelPos.y})`
                            : undefined
                        }
                      >
                        {textToShow}
                      </text>
                    )}
                  </g>
                )
              })}

              <circle cx={CHASSIS_CENTER} cy={CHASSIS_CENTER} r="62" fill="#080F13" fillOpacity="0.45" />
            </g>
          )}

          {/* Fixed Chassis Bezel & Engraved Ticks */}
          <g className="orbit-chassis-layer" pointerEvents="none">
            <circle
              cx={CHASSIS_CENTER}
              cy={CHASSIS_CENTER}
              r="250"
              fill="none"
              stroke="url(#whirlix-metal)"
              strokeWidth={thicknessObj.strokeWidth}
            />
            <circle cx={CHASSIS_CENTER} cy={CHASSIS_CENTER} r="261.25" fill="none" stroke="url(#whirlix-rim)" strokeWidth="2.5" />
            <circle cx={CHASSIS_CENTER} cy={CHASSIS_CENTER} r="231.25" fill="none" stroke="url(#whirlix-rim)" strokeWidth="2" />
            {rimStyle !== 'minimal' &&
              ticks.map((t) => (
                <line
                  key={t.i}
                  x1={t.x1}
                  y1={t.y1}
                  x2={t.x2}
                  y2={t.y2}
                  stroke={rimStyle === 'champagne' ? '#F3DFC1' : '#D1E8D1'}
                  strokeOpacity={t.isMajor ? 0.88 : 0.28}
                  strokeWidth={t.isMajor ? 1.6 : 0.8}
                />
              ))}
          </g>

          {/* Fixed Center Hub */}
          <g transform="translate(260 260) scale(0.75)" pointerEvents="none">
            <circle
              cx="80"
              cy="80"
              r="74"
              fill={hubStyle === 'minimal' ? '#0C1819' : 'url(#whirlix-metal)'}
              stroke={hubStyle === 'champagne' ? 'var(--accent-champagne)' : 'url(#whirlix-rim)'}
              strokeWidth="3"
            />
            <circle cx="80" cy="80" r="59" fill="#0C1819" stroke="#41645A" strokeWidth="1.5" />
            <g transform="translate(30 43) scale(2)">
              <path
                d="M5 8 L15 31 L25 15 L35 31 L45 8"
                fill="none"
                stroke={hubStyle === 'champagne' ? 'var(--accent-champagne)' : 'var(--accent-primary)'}
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle cx="25" cy="5" r="2.2" fill="var(--accent-secondary)" />
            </g>
          </g>

          {/* Fixed Top Pointer with real boundary-crossing kick */}
          <g
            className={`orbit-pointer${spinState === 'spinning' ? ' is-active' : ''}${
              pointerTickActive ? ' is-ticking' : ''
            }`}
            style={{ transformOrigin: '320px 56px' }}
            pointerEvents="none"
          >
            {pointerStyle === 'needle' ? (
              <g transform="translate(298 44)">
                <path
                  d="M22 4 L30 18 L24.5 56 L19.5 56 L14 18 Z"
                  fill="var(--accent-primary)"
                  stroke="#080F13"
                  strokeWidth="2"
                />
                <circle cx="22" cy="14" r="4" fill="#080F13" />
              </g>
            ) : pointerStyle === 'beacon' ? (
              <g transform="translate(296 46)">
                <rect x="8" y="4" width="32" height="14" rx="7" fill="var(--bg-raised)" stroke="url(#whirlix-rim)" strokeWidth="2" />
                <path d="M16 18 H32 L24 52 Z" fill="var(--accent-primary)" stroke="#080F13" strokeWidth="2" />
                <circle cx="24" cy="11" r="3" fill="var(--accent-secondary)" />
              </g>
            ) : (
              <g transform="translate(296 48) scale(0.48)">
                <path d="M18 10 H82 L50 100 Z" fill="url(#whirlix-rim)" stroke="#142523" strokeWidth="3" />
                <path d="M31 20 H69 L50 72 Z" fill="var(--accent-primary)" />
                <path d="M50 28 V56" stroke="#21372B" strokeWidth="2.5" />
              </g>
            )}
          </g>
        </svg>

        {singleOption && (
          <div className="wheel-status-pill" role="status">
            1 eligible choice — add or enable another choice to spin
          </div>
        )}
      </div>

      {showIndexMode && wedges.length > 0 && (
        <div className="wheel-legend" aria-label="Wheel index legend">
          {wedges.map((w) => (
            <span
              key={w.option.id}
              className={`legend-chip${isSettledOrRevealing && winningIndex === w.index ? ' is-winner' : ''}`}
            >
              <span className="legend-dot" style={{ background: w.fill }} aria-hidden="true" />
              <span className="legend-num">{w.index + 1}.</span>
              <span className="legend-text" dir="auto">
                {w.option.text}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  )
})
