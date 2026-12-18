import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();
const read = (p) => readFileSync(join(root, p), 'utf8');

describe('모바일 설치·표시 설정', () => {
  it('viewport가 노치 안전 영역을 쓰도록 선언한다', () => {
    expect(read('index.html')).toContain('viewport-fit=cover');
  });

  it('iOS 홈 화면용 PNG 아이콘을 가리킨다', () => {
    expect(read('index.html')).toContain('apple-touch-icon');
    expect(readFileSync(join(root, 'public/apple-touch-icon.png')).subarray(1, 4).toString()).toBe('PNG');
  });

  it('manifest에 192/512/maskable PNG 아이콘이 있고 파일이 존재한다', () => {
    const icons = JSON.parse(read('public/manifest.webmanifest')).icons;
    expect(icons.some((i) => i.sizes === '192x192' && i.type === 'image/png')).toBe(true);
    expect(icons.some((i) => i.sizes === '512x512' && i.type === 'image/png')).toBe(true);
    expect(icons.some((i) => (i.purpose || '').includes('maskable'))).toBe(true);
    for (const i of icons) expect(() => readFileSync(join(root, 'public', i.src.replace(/^\//, '')))).not.toThrow();
  });

  it('터치 기기에서 입력칸 글자는 16px 이상이라 iOS가 확대하지 않는다', () => {
    const css = read('src/styles.css');
    expect(css).toMatch(/@media \(pointer: coarse\)[\s\S]*font-size:\s*16px/);
  });
});
