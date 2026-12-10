import { describe, expect, it } from 'vitest';
import { manifestPermissions } from '../../src/core/manifestPermissions';

const BASE = ['storage', 'alarms', 'activeTab', 'scripting', 'webNavigation', 'declarativeNetRequestWithHostAccess'];

describe('manifestPermissions', () => {
  it('keeps Chrome running after its windows close, and keeps the offscreen page', () => {
    expect(manifestPermissions('chrome')).toEqual([...BASE, 'offscreen', 'background']);
  });
  it('leaves the Firefox build as it was', () => {
    expect(manifestPermissions('firefox')).toEqual(BASE);
  });
});
