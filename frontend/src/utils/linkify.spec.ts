import { describe, expect, it } from 'vitest'
import { escapeHtml, linkify } from './linkify'

describe('linkify', () => {
  it('escapes <script> tags instead of rendering them', () => {
    const out = linkify('<script>alert(1)</script>')
    expect(out).toBe('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(out).not.toContain('<script')
  })

  it('turns http(s) URLs into safe external links', () => {
    expect(linkify('看 https://example.com/notes 這份')).toBe(
      '看 <a href="https://example.com/notes" target="_blank" rel="noopener">https://example.com/notes</a> 這份',
    )
  })

  it('keeps trailing punctuation outside the link', () => {
    expect(linkify('連結 https://example.com/a.')).toBe(
      '連結 <a href="https://example.com/a" target="_blank" rel="noopener">https://example.com/a</a>.',
    )
  })

  it('cannot break out of the href attribute', () => {
    const out = linkify('https://example.com/"onmouseover="alert(1)')
    expect(out).not.toContain('"onmouseover')
    expect(out).toContain('&quot;onmouseover=')
  })

  it('does not linkify non-http schemes', () => {
    const out = linkify('javascript:alert(1)')
    expect(out).not.toContain('<a ')
    expect(out).toBe('javascript:alert(1)')
  })

  it('escapeHtml escapes the five special characters', () => {
    expect(escapeHtml(`& < > " '`)).toBe('&amp; &lt; &gt; &quot; &#39;')
  })
})
