import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { hostPermissions } from '../../src/core/platformRegistry';
import { manifestPermissions } from '../../src/core/manifestPermissions';

// A Windows checkout (core.autocrlf) has CRLF line ends; the patterns below are written for LF.
const listing = readFileSync('store/listing.md', 'utf8').replace(/\r\n/g, '\n');
/** The short host permission text pasted into the Chrome Web Store dashboard's single field. */
const short = /### Host permission justification[^\n]*\n[\s\S]*?```\n([\s\S]*?)\n```/.exec(listing)?.[1] ?? '';

describe('Chrome Web Store host permission justification', () => {
  it('fits the dashboard field (1,000 characters)', () => {
    expect(short.length).toBeGreaterThan(0);
    expect(short.length).toBeLessThanOrEqual(1000);
  });

  it('explains every host that is not just a homework platform page reader, and each is still in the manifest', () => {
    const origins = hostPermissions();
    for (const host of ['purdue.brightspace.com', '*.gradescope.com', 'mylab.pearson.com', 'socket.pearsoned.com', 'education.wiley.com', 'timetable.mypurdue.purdue.edu']) {
      expect(origins, host).toContain(`https://${host}/*`);
      expect(short, host).toContain(`${host}:`);
    }
    expect(short).toContain('Optional https://*/*');
    for (const host of ['login.purdue.edu', 'idp.purdue.edu', 'sso.purdue.edu', 'casprod.pfw.edu']) {
      expect(origins).toContain(`https://${host}/*`);
      expect(short).toContain(host);
    }
  });
});

describe('Chrome Web Store data usage', () => {
  const usage = /### Data usage\n([\s\S]*?)(?:\n## |$)/.exec(listing)?.[1] ?? '';
  it('declares the feedback the student sends: website content and the optional email', () => {
    expect(usage).toMatch(/Website content/);
    expect(usage).toMatch(/Personally identifiable information/);
    expect(usage).toMatch(/only (when|if) the student (clicks Send|sends feedback)/i);
  });
});

describe('Chrome Web Store permission justifications', () => {
  it('gives a reason for every permission in the Chrome manifest', () => {
    const section = /### Permission justifications\n([\s\S]*?)\n### /.exec(listing)?.[1] ?? '';
    for (const p of manifestPermissions('chrome')) {
      expect(section, p).toMatch(new RegExp(`^- [^:\\n]*\\b${p}\\b[^:\\n]*:`, 'm'));
    }
  });
});
