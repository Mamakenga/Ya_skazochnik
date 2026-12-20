"""QR-коды в стиле сайта (тёмные скруглённые точки на пергаменте).
Запуск: pip install qrcode ; python tools/make_qr.py
Результат: app/img/qr-apk.svg (APK для Android) и app/img/qr-site.svg (сайт — для iPhone)"""
import os
import qrcode

CODES = {
    'qr-apk.svg': ('https://mamakenga.github.io/Ya_skazochnik/ya-skazochnik.apk', 'QR-код: скачать приложение для Android'),
    'qr-site.svg': ('https://mamakenga.github.io/Ya_skazochnik/', 'QR-код: открыть сайт на iPhone'),
}
INK, EYE, PAPER = '#241b3d', '#3a2410', '#f8e8c2'

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

for fname, (url, title) in CODES.items():
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_Q, border=0)
    qr.add_data(url)
    qr.make(fit=True)
    m = qr.get_matrix()
    n = len(m)
    Q = 3  # «тихая зона» вокруг кода, в модулях
    size = n + 2 * Q


    def in_eye(r, c):
        return any(r0 <= r < r0 + 7 and c0 <= c < c0 + 7 for r0, c0 in ((0, 0), (0, n - 7), (n - 7, 0)))


    parts = [f'<rect width="{size}" height="{size}" rx="2.2" fill="{PAPER}"/>']
    # обычные модули — скруглённые квадратики
    for r in range(n):
        for c in range(n):
            if m[r][c] and not in_eye(r, c):
                parts.append(f'<rect x="{c + Q + .06:.2f}" y="{r + Q + .06:.2f}" width=".88" height=".88" rx=".32"/>')
    # «глазки» — скруглённые рамки с точкой внутри
    eyes = []
    for r0, c0 in ((0, 0), (0, n - 7), (n - 7, 0)):
        x, y = c0 + Q, r0 + Q
        eyes.append(f'<rect x="{x + .5}" y="{y + .5}" width="6" height="6" rx="1.8" fill="none" stroke="{EYE}" stroke-width="1"/>')
        eyes.append(f'<rect x="{x + 2}" y="{y + 2}" width="3" height="3" rx=".9" fill="{EYE}"/>')

    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" shape-rendering="geometricPrecision">'
           f'<title>{title}</title>'
           f'{parts[0]}<g fill="{INK}">{"".join(parts[1:])}</g>{"".join(eyes)}</svg>')
    out = os.path.join(ROOT, 'app', 'img', fname)
    open(out, 'w', encoding='utf-8').write(svg)
    print(fname, n, 'модулей')
