import { describe, expect, it } from 'vitest';
import {
  formatMoney,
  isAllowedStatusTransition,
  parsePriceToCents,
  ORDER_STATUSES,
} from '@kafeix/shared';
import { publish, subscribe } from '../src/services/events.js';

describe('para biçimi', () => {
  it('fiyat metnini kuruşa çevirir', () => {
    expect(parsePriceToCents('95,50')).toBe(9550);
    expect(parsePriceToCents('1.250')).toBe(125000);
    expect(parsePriceToCents('12.75')).toBe(1275);
    expect(parsePriceToCents('1,250')).toBe(125000);
  });

  it('geçersiz fiyatı reddeder', () => {
    expect(() => parsePriceToCents('abc')).toThrow();
    expect(() => parsePriceToCents('12,3456')).toThrow();
  });

  it('kuruşu Türkçe para biçiminde gösterir', () => {
    expect(formatMoney(9550, 'TRY')).toContain('95,50');
  });
});

describe('sipariş durum geçişleri', () => {
  it('geçerli zinciri kabul eder', () => {
    expect(isAllowedStatusTransition('new', 'confirmed')).toBe(true);
    expect(isAllowedStatusTransition('confirmed', 'preparing')).toBe(true);
    expect(isAllowedStatusTransition('preparing', 'ready')).toBe(true);
    expect(isAllowedStatusTransition('served', 'completed')).toBe(true);
  });

  it('geçersiz atlamaları reddeder', () => {
    expect(isAllowedStatusTransition('new', 'completed')).toBe(false);
    expect(isAllowedStatusTransition('completed', 'new')).toBe(false);
    expect(isAllowedStatusTransition('cancelled', 'confirmed')).toBe(false);
  });

  it('tüm durumlar tanımlı', () => {
    expect(ORDER_STATUSES).toHaveLength(7);
  });
});

describe('olay kanalı', () => {
  it('aboneye yayın yapar, abonelik iptal edilince susar', () => {
    const received: unknown[] = [];
    const unsubscribe = subscribe('test:kanal', (data) => received.push(data));

    publish('test:kanal', { type: 'deneme', value: 1 });
    unsubscribe();
    publish('test:kanal', { type: 'deneme', value: 2 });

    expect(received).toEqual([{ type: 'deneme', value: 1 }]);
  });
});
