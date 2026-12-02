import { useEffect, useState } from 'react'
import { IconSvg } from '../../components/Icons.jsx'
import { Modal } from '../../components/Modal.jsx'
import {
  copyTextSafely,
  downloadBlob,
  encodeShareFragment,
  renderResultCardPng,
  renderResultCardSvg,
} from '../../utils/share.js'

/**
 * Presentation & Sharing Studio modal:
 * - High-contrast presentation preview + fullscreen trigger
 * - Local PNG and XML-safe SVG result card exports
 * - JSON configuration download and validated URL fragment (#cfg=)
 * - Explicit preview & disclosure before sharing lists/names; excludes notes & history
 */
export function ShareStudioModal({
  open,
  onClose,
  sharePayload,
  activeTitle,
  weightedMode,
  options,
  tokens,
  onEnterFocusFullscreen,
}) {
  const [pngPreviewUrl, setPngPreviewUrl] = useState('')
  const [pngBlob, setPngBlob] = useState(null)
  const [copyStatus, setCopyStatus] = useState('')
  const [linkCopied, setLinkCopied] = useState(false)
  const [disclosureAccepted, setDisclosureAccepted] = useState(false)
  const [showPayloadPreview, setShowPayloadPreview] = useState(false)

  const displayTitle = sharePayload?.titleOverride || activeTitle
  const fragmentInfo = encodeShareFragment({
    title: displayTitle,
    weightedMode,
    options,
  })
  const shareUrl =
    typeof window !== 'undefined' && fragmentInfo.ok
      ? `${window.location.origin}${window.location.pathname}${fragmentInfo.fragment}`
      : ''

  useEffect(() => {
    if (!open) return undefined
    let active = true
    let objectUrl = ''
    setDisclosureAccepted(false)

    renderResultCardPng({
      title: displayTitle,
      winnerText: sharePayload?.winnerText || displayTitle || 'Whirlix Studio',
      probabilityText:
        sharePayload?.probabilityText || `${options.filter((o) => o.enabled).length} active options`,
      modeLabel: sharePayload?.modeLabel || 'Decision Studio',
      timestamp: sharePayload?.timestamp || Date.now(),
      tokens,
    })
      .then((blob) => {
        if (!active) return
        objectUrl = URL.createObjectURL(blob)
        setPngBlob(blob)
        setPngPreviewUrl(objectUrl)
      })
      .catch(() => {
        if (active) setPngPreviewUrl('')
      })

    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [open, sharePayload, displayTitle, options, tokens])

  const handleDownloadPng = () => {
    if (!pngBlob) return
    downloadBlob('whirlix-decision-card.png', pngBlob, 'image/png')
  }

  const handleDownloadSvg = () => {
    const svgString = renderResultCardSvg({
      title: displayTitle,
      winnerText: sharePayload?.winnerText || displayTitle || 'Whirlix Studio',
      probabilityText:
        sharePayload?.probabilityText || `${options.filter((o) => o.enabled).length} active options`,
      modeLabel: sharePayload?.modeLabel || 'Decision Studio',
      timestamp: sharePayload?.timestamp || Date.now(),
      tokens,
    })
    downloadBlob('whirlix-decision-card.svg', svgString, 'image/svg+xml;charset=utf-8')
  }

  const handleDownloadJson = () => {
    const data = {
      brand: 'Whirlix',
      schemaVersion: 2,
      title: displayTitle,
      weightedMode,
      options,
    }
    downloadBlob('whirlix-wheel-config.json', JSON.stringify(data, null, 2), 'application/json')
  }

  const handleCopyResult = async () => {
    const text = sharePayload?.winnerText
      ? `${displayTitle}: ${sharePayload.winnerText} (${sharePayload.probabilityText || 'Whirlix'})`
      : displayTitle
    const res = await copyTextSafely(text)
    setCopyStatus(res.ok ? 'Result copied to clipboard.' : 'Clipboard access blocked by browser.')
  }

  const handleCopyLink = async () => {
    if (!shareUrl || !disclosureAccepted) return
    const res = await copyTextSafely(shareUrl)
    if (res.ok) {
      setLinkCopied(true)
      setCopyStatus('Configuration link copied to clipboard.')
      setTimeout(() => setLinkCopied(false), 2000)
    } else {
      setCopyStatus('Clipboard blocked — copy the link directly from the field below.')
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Presentation & Share Studio"
      subtitle="Present outcomes cleanly or export locally generated PNG/SVG cards and privacy-safe configs."
      width="lg"
    >
      <div className="stack-lg">
        <div className="share-preview-frame">
          {pngPreviewUrl ? (
            <img
              src={pngPreviewUrl}
              alt="Preview of locally rendered Whirlix result card"
              className="share-preview-img"
            />
          ) : (
            <div className="empty-state-box">Generating local presentation card…</div>
          )}
        </div>

        <div className="share-actions-row">
          {onEnterFocusFullscreen && (
            <button
              type="button"
              className="btn-primary-sm"
              onClick={() => {
                onClose()
                onEnterFocusFullscreen()
              }}
            >
              <IconSvg name="expand" size={15} />
              Enter Fullscreen Stage
            </button>
          )}
          <button type="button" className="btn-secondary" disabled={!pngBlob} onClick={handleDownloadPng}>
            <IconSvg name="download" size={15} />
            PNG Card
          </button>
          <button type="button" className="btn-ghost" onClick={handleDownloadSvg}>
            <IconSvg name="download" size={15} />
            SVG Card
          </button>
          <button type="button" className="btn-ghost" onClick={handleDownloadJson}>
            <IconSvg name="download" size={15} />
            Config JSON
          </button>
          <button type="button" className="btn-ghost" onClick={handleCopyResult}>
            <IconSvg name="copy" size={15} />
            Copy Result
          </button>
        </div>

        <div className="share-link-box">
          <div className="allocator-label-row">
            <span className="field-label">Shareable URL Fragment (History & personal notes excluded)</span>
            <button type="button" className="btn-text-sm" onClick={() => setShowPayloadPreview((v) => !v)}>
              {showPayloadPreview ? 'Hide included items' : `Preview ${options.length} included items`}
            </button>
          </div>

          {showPayloadPreview && (
            <div className="vault-chips-preview">
              {options.map((o) => (
                <span key={o.id} className="preview-chip">
                  {o.text}
                </span>
              ))}
            </div>
          )}

          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={disclosureAccepted}
              onChange={(e) => setDisclosureAccepted(e.target.checked)}
            />
            <span>
              I confirm this option list (including any participant names) is safe to embed in a share link.
            </span>
          </label>

          {fragmentInfo.ok ? (
            <div className="add-choice-row">
              <input
                id="share-url-input"
                type="text"
                readOnly
                className="field-input mono-num"
                value={disclosureAccepted ? shareUrl : 'Confirm disclosure above to reveal share link'}
                onFocus={(e) => disclosureAccepted && e.target.select()}
              />
              <button
                type="button"
                className="btn-secondary"
                disabled={!disclosureAccepted}
                onClick={handleCopyLink}
              >
                <IconSvg name="copy" size={15} />
                {linkCopied ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          ) : (
            <p className="field-error">{fragmentInfo.error}</p>
          )}
          {copyStatus && <p className="muted-caption">{copyStatus}</p>}
        </div>
      </div>
    </Modal>
  )
}
