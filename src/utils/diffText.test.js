import { describe, it, expect } from 'vitest';
import { diffParts } from './diffText';

describe('diffParts', () => {
  it('isolates only the added tag', () => {
    const d = diffParts('<video><source></video>', '<video><source><track kind="captions"></video>');
    expect(d).toEqual({ same: '<video><source>', removed: '', added: '<track kind="captions">', end: '</video>' });
  });
  it('shows a replaced value and handles missing input', () => {
    expect(diffParts('alt=""', 'alt="Logo"')).toMatchObject({ removed: '', added: 'Logo' });
    expect(diffParts('color:#999', 'color:#555')).toMatchObject({ removed: '#999', added: '#555' });
    expect(diffParts('<b width=300>', '<b width=400>')).toMatchObject({ removed: '300', added: '400' });
    expect(diffParts(null, 'x')).toEqual({ same: '', removed: '', added: 'x', end: '' });
  });
});
