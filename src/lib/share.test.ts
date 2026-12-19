import { describe, expect, it } from 'vitest';
import { defaultSettings, newTrip } from '../defaults';
import { decodeTrip, encodeTrip } from './share';
import { directionsChunks, directionsUrl } from './gmaps';

describe('Teilen', () => {
  it('Hin und zurück', async () => {
    const t = newTrip({ ...defaultSettings(), home: { name: 'Köln', lat: 50.94, lon: 6.96 } }, 'Test');
    t.pinned = ['roros'];
    t.feedback = [{ id: 'geiranger', liked: false, tags: ['fjords'] }];
    const data = await encodeTrip(t);
    expect(data).not.toMatch(/[/+=]/);
    const back = await decodeTrip(data);
    expect(back.settings).toEqual(t.settings);
    expect(back.pinned).toEqual(['roros']);
    expect(back.feedback[0]).toMatchObject({ id: 'geiranger', liked: false });
  });
  it('kaputter Link', async () => {
    await expect(decodeTrip('abc')).rejects.toThrow();
  });
  it('Google-Maps-Links', () => {
    const pts = Array.from({ length: 23 }, (_, i) => ({ lat: 60 + i / 10, lon: 10 }));
    expect(directionsUrl(pts.slice(0, 3))).toContain('waypoints=60.10000%2C10.00000');
    const chunks = directionsChunks(pts);
    expect(chunks).toHaveLength(3);
  });
});
