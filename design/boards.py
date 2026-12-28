# -*- coding: utf-8 -*-
"""Schematic mock-up of the new layout of "Светлина - Аудио". Writes the artboards for the design canvas and one plain
preview page per board. Usage: python3 -I boards.py <output folder>. Nothing here touches the program."""
import json, os, sys, html as H

OUT = sys.argv[1]
os.makedirs(f'{OUT}/project', exist_ok=True); os.makedirs(f'{OUT}/preview', exist_ok=True)
INK, MUTED, LINE, GROUND, PAPER, FILL, NEW, BAD = '#1b2025', '#56606a', '#aab3ba', '#eceff1', '#ffffff', '#dfe4e8', '#1a55b0', '#b1301c'
FONT = "'Sofia Sans', 'Helvetica Neue', Arial, sans-serif"
W = 1080
FILES = {'map': 'Main', 'before': 'Predi', 'live': 'NaZhivo', 'bad': 'Problem', 'after': 'Sled', 'system': 'Sistemata', 'channel': 'Kanal', 'phone': 'Telefon', 'modes': 'Rezhimi', 'draft': 'Chernova', 'keep': 'Nalichnoto'}
href = lambda k: FILES[k] + '.dc.html'

# ---- small parts -----------------------------------------------------------------------------------------------------
def tag(t, c=NEW, dash=False):
    return f'<span style="display: inline-block; padding: 1px 12px 3px; border: 2px {"dashed" if dash else "solid"} {c}; border-radius: 999px; color: {c}; font-size: 22px; line-height: 28px; font-weight: 600; white-space: nowrap">{t}</span>'
def btn(t, strong=False):
    return f'<button type="button" style="min-height: 56px; padding: 0 22px; border: 2px solid {INK}; border-radius: 10px; background: {INK if strong else PAPER}; color: {PAPER if strong else INK}; font: 600 26px/1.2 {FONT}">{t}</button>'
def row(items, gap=16, extra=''):
    return f'<div style="display: flex; flex-wrap: wrap; gap: {gap}px; align-items: center; {extra}">{"".join(items)}</div>'
def ul(items):
    lis = ''.join(f'<li style="padding: 0">{i}</li>' for i in items)
    return f'<ul style="margin: 0; padding: 0 0 0 26px; display: flex; flex-direction: column; gap: 6px; font-size: 26px; line-height: 34px">{lis}</ul>'
def p(t, size=26, color=INK, weight=400):
    return f'<p style="margin: 0; font-size: {size}px; line-height: {round(size * 1.3)}px; color: {color}; font-weight: {weight}">{t}</p>'
def ok(s=44, c=INK):
    return f'<svg aria-hidden="true" width="{s}" height="{s}" viewBox="0 0 20 20" style="flex: none; fill: none; stroke: {c}; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round"><circle cx="10" cy="10" r="8"/><path d="M6.5 10.2l2.4 2.4 4.6-5"/></svg>'
def bad(s=44, c=BAD):
    return f'<svg aria-hidden="true" width="{s}" height="{s}" viewBox="0 0 20 20" style="flex: none"><path d="M10 1l9 9-9 9-9-9z" fill="{c}"/><path d="M7.4 7.4l5.2 5.2M12.6 7.4l-5.2 5.2" stroke="#fff" stroke-width="1.9" stroke-linecap="round"/></svg>'

def source(was):
    q = [f'„{x}“' for x in was.split(', ')]
    return q[0] if len(q) == 1 else ', '.join(q[:-1]) + ' и ' + q[-1]
def block(code, title, body, was='', kind='', mark='', grow='1 1 0', main=False, style=''):
    """One numbered block. kind: '' | 'new' | 'later'."""
    border = f'3px solid {INK}' if main else (f'3px dashed {LINE}' if kind == 'later' else f'2px solid {LINE}')
    chip = {'new': tag('ново'), 'later': tag('по-късно', MUTED, True)}.get(kind, '')
    foot = f'<p style="margin: auto 0 0; padding-top: 6px; font-size: 22px; line-height: 28px; color: {MUTED}">От {source(was)}</p>' if was else ''
    return f'''<section style="flex: {grow}; min-width: 0; box-sizing: border-box; padding: 24px 26px 22px; display: flex; flex-direction: column; gap: 14px; background: {PAPER}; border: {border}; border-radius: 14px; {style}">
<div style="display: flex; gap: 14px; align-items: center"><span style="flex: none; min-width: 58px; box-sizing: border-box; padding: 2px 10px 4px; border-radius: 8px; background: {FILL}; font-size: 26px; line-height: 34px; font-weight: 700; text-align: center">{code}</span>{mark}<h2 style="margin: 0; flex: 1 1 0; min-width: 0; font-size: 34px; line-height: 40px; font-weight: 700">{title}</h2>{chip}</div>
{body}
{foot}
</section>'''
def cols(*blocks, gap=22): return f'<div style="display: flex; gap: {gap}px; align-items: stretch">{"".join(blocks)}</div>'
def stack(*blocks, grow='1 1 0', gap=22): return f'<div style="flex: {grow}; min-width: 0; display: flex; flex-direction: column; gap: {gap}px">{"".join(blocks)}</div>'

CHAIN = ['24R', 'AVB', 'Мак', 'SuperRack', 'USB', '32-ката', 'Main', 'изход']
def chain(broken=None):
    out = []
    for i, n in enumerate(CHAIN):
        b = n == broken
        dot = bad(30) if b else ok(26, MUTED)
        out.append(f'<span style="display: flex; align-items: center; gap: 7px; font-size: 22px; line-height: 28px; font-weight: {700 if b else 500}; color: {BAD if b else MUTED}; white-space: nowrap">{dot}{n}</span>')
    return f'<div style="display: flex; justify-content: space-between; align-items: center; padding: 14px 40px; border-top: 2px solid {LINE}; background: {PAPER}">{"".join(out)}</div>'

PLACES = [('before', '1', 'Преди служба'), ('live', '2', 'На живо'), ('after', '3', 'След служба'), ('system', '4', 'Системата')]
def shell(on, broken=None, rec=True):
    tabs = ''
    for k, n, t in PLACES:
        sel = k == on
        num = f'<span style="margin-left: 10px">{bad(28)}</span>' if (k == 'live' and broken) else ''
        tabs += f'<a href="{href(k)}" style="flex: 1 1 auto; min-height: 64px; box-sizing: border-box; padding: 0 16px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: {INK if sel else "transparent"}; color: {PAPER if sel else INK}; font-size: 29px; line-height: 34px; font-weight: 700; text-decoration: none; white-space: nowrap">{t}{num}</a>'
    red = f'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20"><circle cx="10" cy="10" r="9" fill="{BAD if rec else LINE}"/></svg>'
    chip = lambda x: f'<span style="display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 18px; border: 2px solid {LINE}; border-radius: 10px; font-size: 24px; line-height: 30px; font-weight: 600">{x}</span>'
    return f'''<header style="background: {PAPER}; border-bottom: 3px solid {INK}">
<div style="display: flex; align-items: center; gap: 14px; padding: 20px 40px 12px"><a href="{href('map')}" style="flex: 1 1 0; color: {INK}; font-size: 28px; line-height: 34px; font-weight: 700; text-decoration: none">Светлина - Аудио</a>{chip('Търси')}{chip(red + 'Запис')}{chip('Настройки')}</div>
<nav aria-label="Места" style="display: flex; gap: 8px; padding: 0 40px 14px">{tabs}</nav>
{chain(broken)}
</header>'''
def head(q, sub=''):
    s = p(sub, 28, MUTED) if sub else ''
    return f'<div style="display: flex; flex-direction: column; gap: 6px"><h1 style="margin: 0; font-size: 58px; line-height: 64px; font-weight: 800; letter-spacing: -0.01em">{q}</h1>{s}</div>'
def board(top, *parts):
    return f'<div style="width: {W}px; height: @H@px; box-sizing: border-box; background: {GROUND}; color: {INK}; font-family: {FONT}; display: flex; flex-direction: column">{top}<main style="flex: 1 1 auto; padding: 34px 40px 40px; display: flex; flex-direction: column; gap: 22px">{"".join(parts)}</main></div>'

def meters(vals, h=190, w=34, hot=()):
    return ''.join(f'<span style="flex: 1 1 0; max-width: {w}px; height: {h}px; display: flex; align-items: flex-end; background: {FILL}; border-radius: 6px; overflow: hidden"><span style="width: 100%; height: {v}%; background: {BAD if i in hot else MUTED}"></span></span>' for i, v in enumerate(vals))
def group(name, vals, hot=(), h=190, flex=None):
    return f'<div style="flex: {flex or len(vals)} 1 0; min-width: 0; display: flex; flex-direction: column; gap: 8px"><div style="display: flex; gap: 7px">{meters(vals, h, 40, hot)}</div><span style="font-size: 24px; line-height: 30px; color: {MUTED}">{name}</span></div>'

# ---- boards ----------------------------------------------------------------------------------------------------------
B = {}
def arrow(n, x, y, length, label):
    return f'<svg role="img" aria-label="{label}" width="{length}" height="8" viewBox="0 0 {length} 8" preserveAspectRatio="none" style="position: absolute; left: {x}px; top: {y - 4}px; width: {length}px; height: 8px; overflow: visible; fill: none; stroke: {INK}; stroke-width: 4; stroke-linecap: round; stroke-linejoin: round"><defs><marker id="dc-arrow-head-filled-{n}" orient="auto" markerWidth="5" markerHeight="5" refX="2" refY="2" overflow="visible"><path d="M0 0 L4 2 L0 4 Z" fill="{INK}" stroke="none" style="stroke: none; fill: {INK}; fill: context-stroke"/></marker></defs><path d="M 0 4 L {length - 8} 4" marker-end="url(#dc-arrow-head-filled-{n})"></path></svg>'
def card(x, y, w, h, inner, link=None, main=False, bg=PAPER, align='flex-start'):
    el, at = ('a', f'href="{href(link)}" ') if link else ('div', '')
    return f'<{el} {at}style="position: absolute; left: {x}px; top: {y}px; width: {w}px; height: {h}px; box-sizing: border-box; padding: 20px 24px; display: flex; align-items: {align}; background: {bg}; border: {"3px solid " + INK if main else "2px solid " + LINE}; border-radius: 14px; color: {INK}; text-decoration: none; font-size: 26px; line-height: 35px"><span>{inner}</span></{el}>'
def label(x, y, t, size=26, w=952, weight=600, color=MUTED):
    return f'<div style="position: absolute; left: {x}px; top: {y}px; width: {w}px; font-size: {size}px; line-height: {round(size * 1.25)}px; font-weight: {weight}; color: {color}">{t}</div>'
big = lambda n, t: f'<b style="font-size: 36px; line-height: 44px">{n} {t}</b>'
q = lambda t: f'<span style="color: {MUTED}">{t}</span>'
B['map'] = ('Картата', 'Новата подредба на Светлина - Аудио', f'''<div style="position: relative; width: {W}px; height: @H@px; background: {GROUND}; color: {INK}; font-family: {FONT}">
{arrow(1, 344, 588, 55, 'От Преди служба към На живо')}
{arrow(2, 680, 588, 55, 'От На живо към След служба')}
<h1 style="position: absolute; left: 64px; top: 52px; width: 952px; margin: 0; font-size: 58px; line-height: 64px; font-weight: 800">Денят на едно място</h1>
{label(64, 124, 'Светлина - Аудио, схема на новата подредба', 28, weight=400)}
{card(64, 196, 952, 128, '<b style="font-size: 32px; line-height: 42px">Винаги горе</b><br>Пътят на звука, търсене, запис, настройки', align='center')}
{card(64, 380, 280, 416, big(1, 'Преди служба') + '<br>' + q('Готови ли сме?') + '<br><br>Проверка<br>Записът<br>Какво е различно<br>Списък за човека', 'before', True)}
{card(400, 380, 280, 416, big(2, 'На живо') + '<br>' + q('Наред ли е звукът?') + '<br><br>Проблеми<br>Нива<br>Запис<br>Темпо', 'live', True)}
{card(736, 380, 280, 416, big(3, 'След служба') + '<br>' + q('Какво стана?') + '<br><br>Денят на една линия<br>Проблеми<br>Записано<br>Дневник и въпроси', 'after', True)}
{card(64, 852, 952, 176, big(4, 'Системата') + '<br>' + q('Как е свързано и как работи?') + '<br>Връзки, помощ и ръководства, параметри, версии, устройства', 'system', True)}
{label(64, 1072, 'Отварят се отвсякъде')}
{card(64, 1116, 448, 160, '<b style="font-size: 32px; line-height: 42px">5 Картата на канала</b><br>Всичко за един канал заедно', 'channel')}
{card(568, 1116, 448, 160, '<b style="font-size: 32px; line-height: 42px">Помощ при проблема</b><br>Нужното правило стои до него', 'bad')}
{label(64, 1320, '7 Три режима, без акаунти')}
{card(64, 1364, 280, 140, '<b style="font-size: 32px; line-height: 42px">Техник</b><br>целият ап', 'modes')}
{card(400, 1364, 280, 140, '<b style="font-size: 32px; line-height: 42px">Доброволец</b><br>готово ли е', 'modes')}
{card(736, 1364, 280, 140, '<b style="font-size: 32px; line-height: 42px">Музикант</b><br>Моите IEM и клик', 'modes')}
</div>''', 1572)

B['before'] = ('1 Преди служба', 'Преди служба', board(shell('before', rec=False), head('Готови ли сме?'),
    block('1А', 'Готово до кросоувъра', p('Едно изречение: готово е, или какво точно липсва. Под него е бутонът за нова проверка.') + row([btn('Провери сега', True)]), 'Проверка', main=True, mark=ok(48)),
    cols(block('1Б', 'Звукът', ul(['целият път', 'отворените канали', 'закъснението през Мака']) + p('Вижда се само което не е наред. Останалото се отваря.', 24, MUTED), 'Проверка'),
         block('1В', 'Записът', ul(['песен, готови писти, loop', 'писти без вход', 'какво влиза в коя писта', 'място на диска']) + row([btn('Днес няма да записвам')]), 'Запис')),
    cols(block('1Г', 'Какво е различно', p('От последния път, когато всичко работеше. За всяка промяна пита:') + p('Вие ли го направихте?', 26, INK, 700) + row([btn('Да, ние'), btn('Не')]), 'Промени, Връзки'),
         block('1Д', 'За човека', ul(['кросоувър и усилватели', 'батерии на микрофоните', 'един микрофон през колоните', 'IEM на всеки']) + p('Програмата не ги вижда, затова пита.', 24, MUTED), 'Проверка')),
    cols(block('1Е', 'Сега всичко работи', p('Запомня настройките. По тях после се вижда какво се е променило.') + row([btn('Запомни')]), 'Проверка'),
         block('1Ж', 'Нова служба', p('Нова папка и песен за запис от шаблона, проверени срещу пултовете.'), kind='later'))), 0)

B['live'] = ('2 На живо', 'На живо, всичко е наред', board(shell('live'), head('Наред ли е звукът?'),
    block('2А', 'Да. Пътят е цял до кросоувъра.', p('Едно изречение, което се чете от два метра. Щом има проблем, това място става него.'), 'Сега', main=True, mark=ok(56)),
    cols(block('2Б', 'Нива', f'<div style="display: flex; gap: 26px">{group("Гласове", [62, 48, 55, 30, 71, 44], h=220)}{group("Инструменти", [66, 72, 40, 58, 35, 50, 61], h=220)}</div>' + f'<div style="display: flex; gap: 26px">{group("Main", [70, 68], h=150, flex=2)}{group("Групи", [60, 52, 47, 64], h=150, flex=4)}</div>' + p('Всички канали наведнъж. Натискаш канал и се отваря картата му.') + row([btn('Сега', True), btn('Назад във времето')]), 'Нива', grow='1.75 1 0'),
         stack(block('2В', 'Запис', p('00:42:10', 48, INK, 700) + p('29 писти, 2 мълчат'), 'Запис'),
               block('2Г', 'Темпо', p('72', 48, INK, 700) + p('дилеят съвпада с клика'), 'Темпо'),
               block('2Д', 'Последно', p('Трите най-нови реда от дневника.'), 'Сега')))), 0)

def slim(code, title, text): return f'<section style="flex: 1 1 0; min-width: 0; box-sizing: border-box; padding: 16px 20px; display: flex; gap: 14px; align-items: center; background: {PAPER}; border: 2px solid {LINE}; border-radius: 14px"><span style="flex: none; padding: 2px 10px 4px; border-radius: 8px; background: {FILL}; font-size: 26px; line-height: 34px; font-weight: 700">{code}</span><p style="margin: 0; font-size: 26px; line-height: 32px"><b>{title}</b><br>{text}</p></section>'
def step(n, t): return f'<li style="padding: 0">{t}</li>'
where = f'<div style="display: flex; align-items: center; gap: 12px; font-size: 26px; line-height: 32px; font-weight: 600">{ok(32, MUTED)}<span>SuperRack</span><svg aria-hidden="true" width="90" height="10" viewBox="0 0 90 10"><path d="M2 5H88" stroke="{BAD}" stroke-width="4" stroke-dasharray="10 9"/></svg>{bad(38)}<span style="color: {BAD}">USB</span><svg aria-hidden="true" width="90" height="10" viewBox="0 0 90 10"><path d="M2 5H88" stroke="{BAD}" stroke-width="4" stroke-dasharray="10 9"/></svg>{ok(32, MUTED)}<span>32-ката</span></div>'
B['bad'] = ('2 На живо, има проблем', 'На живо, когато има проблем', board(shell('live', 'USB'), head('Наред ли е звукът?'),
    block('2А', 'Не. Макът не вижда 32-ката.', where + p('Обработеният звук се връща точно по този кабел.')
          + f'<div style="display: flex; flex-direction: column; gap: 8px"><h3 style="margin: 0; font-size: 28px; line-height: 36px; font-weight: 700">Какво да направиш</h3><ol style="margin: 0; padding: 0 0 0 34px; display: flex; flex-direction: column; gap: 6px; font-size: 28px; line-height: 36px">{step(1, "Виж дали 32-ката е включена.")}{step(2, "Виж дали USB кабелът е на място.")}</ol></div>'
          + f'<div style="padding: 14px 20px; border: 2px solid {LINE}; border-radius: 10px; display: flex; flex-direction: column; gap: 2px">{p("От ръководството", 26, INK, 700)}{p("Правилото за този проблем и страницата, на която пише.", 26)}</div>'
          + row([btn('Нормално е'), btn('Проблем е'), btn('Решено')])
          + f'<label style="display: flex; flex-direction: column; gap: 6px; font-size: 24px; line-height: 30px; color: {MUTED}">Коментар към Claude<input type="text" style="min-height: 56px; box-sizing: border-box; width: 100%; border: 2px solid {LINE}; border-radius: 10px; background: {PAPER}; font: 400 26px/1.2 {FONT}"></label>'
          + p('Колко е сигурно и какво точно е видяно, се отваря с натискане.', 24, MUTED), 'Сега', main=True, mark=bad(56), style=f'border-color: {BAD}'),
    block('', 'Още 2 неща чакат', p('По ред на важност, на по един ред. Натискаш и се отваря.'), 'Сега').replace(f'<span style="flex: none; min-width: 58px; box-sizing: border-box; padding: 2px 10px 4px; border-radius: 8px; background: {FILL}; font-size: 26px; line-height: 34px; font-weight: 700; text-align: center"></span>', ''),
    block('2Б', 'Нива', f'<div style="display: flex; gap: 26px">{group("Засегнати", [4, 3, 5, 4, 2, 4], hot=(0,1,2,3,4,5), h=90)}{group("Останалите", [66, 72, 40, 58, 35, 50, 61], h=90)}</div>', 'Нива'),
    cols(slim('2В', 'Запис', '00:42:10'), slim('2Г', 'Темпо', '72'), slim('2Д', 'Последно', '3 реда'), gap=16)), 0)

def timeline():
    import math
    pts = [18, 22, 60, 72, 66, 78, 70, 74, 40, 34, 38, 36, 41, 37, 35, 39, 62, 70, 30, 16]
    n = len(pts); xs = [8 + i * (932 / (n - 1)) for i in range(n)]
    path = 'M' + ' L'.join(f'{x:.0f} {150 - v * 1.6:.0f}' for x, v in zip(xs, pts))
    marks = ''.join(f'<path d="M{x} 6V150" stroke="{BAD}" stroke-width="3" stroke-dasharray="6 6"/><path d="M{x} -2l11 11-11 11-11-11z" fill="{BAD}"/>' for x in (300, 742))
    rec = f'<rect x="104" y="164" width="700" height="14" rx="7" fill="{INK}"/>'
    svg = f'<svg role="img" aria-label="Нивото през деня с отбелязани проблеми и времето на записа" width="948" height="186" viewBox="0 -4 948 186" style="display: block; width: 100%; height: auto; overflow: visible"><path d="{path} L940 150 L8 150Z" fill="{FILL}"/><path d="{path}" fill="none" stroke="{MUTED}" stroke-width="4" stroke-linejoin="round"/>{marks}{rec}</svg>'
    key = f'<div style="display: flex; flex-wrap: wrap; gap: 6px 30px; font-size: 24px; line-height: 30px; color: {MUTED}"><span style="display: flex; align-items: center; gap: 10px"><span style="width: 26px; height: 5px; background: {MUTED}"></span>ниво</span><span style="display: flex; align-items: center; gap: 10px">{bad(24)}проблем</span><span style="display: flex; align-items: center; gap: 10px"><span style="width: 30px; height: 12px; border-radius: 6px; background: {INK}"></span>записва се</span></div>'
    return svg + key
B['after'] = ('3 След служба', 'След служба', board(shell('after', rec=False), head('Какво стана и какво да оправим?'),
    block('3А', 'Денят на една линия', timeline() + p('Натискаш момент и виждаш какво е било преди и след него.'), 'Нива, Дневник', 'new', main=True),
    cols(block('3Б', 'Проблеми', ul(['отворени и решени', 'колко пъти се е случвало', 'коментар към Claude']) + p('Списъкът за следващата репетиция.', 24, MUTED), 'Сега'),
         block('3В', 'Записано', ul(['записите по дати', 'дължина и писти', 'свободно място'] ), 'Запис')),
    cols(block('3Г', 'Дневник', p('Пълният, по дни. С филтър: проблеми, запис, връзки.'), 'Дневник'),
         block('3Д', 'Въпроси', p('Към теб и към Claude. Какво е научила програмата.'), 'Въпроси')),
    block('3Е', 'История на връзките', p('Всяка подредба с дата. Сравняваш я със сегашната и отбелязваш „тогава всичко работеше“.'), 'Промени')), 0)

def cables():
    C = ['#1a55b0', '#b06a00', '#2c7a57', '#8b3f8f', '#56606a']
    dev = lambda x, w, n: f'<rect x="{x}" y="2" width="{w}" height="246" rx="12" fill="{GROUND}" stroke="{LINE}" stroke-width="2"/><text x="{x + 16}" y="36" font-size="26" font-weight="700" fill="{INK}">{n}</text>'
    y = [66, 104, 142, 180, 218]; a = [2, 0, 1, 4, 3]; b = [1, 3, 0, 2, 4]
    s = dev(4, 250, '24R') + dev(349, 250, 'SuperRack') + dev(694, 250, '32-ката')
    for i in range(5):
        c = C[i]; y1, y2, y3 = y[i], y[a[i]], y[b[a[i]]]
        s += f'<path d="M34 {y1} C130 {y1} 130 {y2} 226 {y2} H379 C474 {y2} 474 {y3} 569 {y3} H880" fill="none" stroke="{c}" stroke-width="5"/><circle cx="34" cy="{y1}" r="9" fill="{PAPER}" stroke="{c}" stroke-width="5"/><path d="M880 {y3 - 12}l20 12-20 12z" fill="{c}"/>'
    return f'<svg role="img" aria-label="Скица на кабелите от 24R през SuperRack до 32-ката" viewBox="0 0 948 250" style="display: block; width: 100%; height: auto; font-family: {FONT}">{s}</svg>'
B['system'] = ('4 Системата', 'Системата', board(shell('system', rec=False), head('Как е свързано и как работи?'),
    block('4А', 'Връзки', row([btn('Схема'), btn('Кабели', True), btn('Канал по канал')]) + row([btn('Служба', True), btn('Studio One'), btn('Заедно'), btn('IEM на кого'), btn('Изглед'), btn('?')], 12) + cables()
          + p('Рисунката остава същата. „Изглед“ събира: цветове, няколко, само заетите, резерв, спрени. Зад „?“ е легендата.'), 'Връзки', main=True),
    cols(block('4Б', 'Какво става, ако…', p('Чернова върху самите „Връзки“ (4А). Тръгва от истинското в момента.') + f'<a href="{href("draft")}" style="font-size: 26px; line-height: 34px; font-weight: 700; color: {NEW}">Виж лист 8</a>', 'Връзки'),
         block('4В', 'Помощ', ul(['правила по проблем', 'ръководства на нужната страница', 'за музикантите', 'правила за запис']), 'Помощ, Запис')),
    cols(block('4Г', 'Параметри', p('Търсене във всичко, което пултовете казват.'), 'Параметри'),
         block('4Д', 'Версии', p('Кое имаме, кое чака и какъв е рискът.'), 'Версии'),
         block('4Е', 'Достъп', p('Телефони, таблети и кодове.'), 'Устройства'))), 0)

def draftpic():
    dev = lambda x, w, n, h=214: f'<rect x="{x}" y="2" width="{w}" height="{h}" rx="12" fill="{GROUND}" stroke="{LINE}" stroke-width="2"/><text x="{x + 16}" y="36" font-size="26" font-weight="700" fill="{INK}">{n}</text>'
    s = dev(4, 230, '24R', 282) + dev(330, 230, 'SuperRack') + dev(656, 288, '32-ката', 282)
    for y1, y2, y3 in ((66, 100, 66), (142, 66, 142), (180, 176, 180)):
        s += f'<path d="M34 {y1} C120 {y1} 120 {y2} 206 {y2} H358 C450 {y2} 600 {y3} 690 {y3} H890" fill="none" stroke="{LINE}" stroke-width="4"/><circle cx="34" cy="{y1}" r="8" fill="{PAPER}" stroke="{LINE}" stroke-width="4"/><path d="M890 {y3 - 11}l18 11-18 11z" fill="{LINE}"/>'
    s += f'<path d="M206 138 H540 C600 138 600 104 690 104" fill="none" stroke="{NEW}" stroke-width="4" stroke-dasharray="3 10" stroke-linecap="round"/>'
    s += f'<path d="M34 104 C120 104 120 138 206 138 C270 138 250 252 330 252 H560 C640 252 610 104 690 104 H890" fill="none" stroke="{NEW}" stroke-width="7"/><circle cx="34" cy="104" r="10" fill="{PAPER}" stroke="{NEW}" stroke-width="6"/><path d="M890 90l24 14-24 14z" fill="{NEW}"/>'
    s += f'<text x="445" y="126" font-size="24" fill="{MUTED}" text-anchor="middle">сега: USB 39</text><text x="445" y="284" font-size="24" font-weight="700" fill="{NEW}" text-anchor="middle">ако: направо по AVB 2</text>'
    s += f'<circle cx="690" cy="104" r="17" fill="{PAPER}" stroke="{NEW}" stroke-width="6"/><circle cx="690" cy="104" r="6" fill="{NEW}"/><text x="720" y="90" font-size="24" font-weight="700" fill="{INK}">7 Вокал 2</text>'
    return f'<svg role="img" aria-label="Връзките с една пробна промяна: канал 7 на 32-ката взима направо по AVB вместо през SuperRack" viewBox="0 0 948 300" style="display: block; width: 100%; height: auto; font-family: {FONT}">{s}</svg>'
def effects(rows):
    c = f'padding: 12px 12px 12px 0; border-bottom: 2px solid {FILL}; font-size: 26px; line-height: 33px; text-align: left; vertical-align: top'
    h = lambda t: f'<th scope="col" style="padding: 0 12px 8px 0; border-bottom: 3px solid {INK}; font-size: 24px; line-height: 30px; font-weight: 600; text-align: left; color: {MUTED}">{t}</th>'
    r = ''.join(f'<tr><th scope="row" style="{c}; font-weight: 700">{a}</th><td style="{c}">{b}</td><td style="{c}; font-weight: {700 if x else 400}; color: {NEW if x else INK}">{d}</td></tr>' for a, b, d, x in rows)
    return f'<table class="t" style="width: 100%"><thead><tr>{h("Къде")}{h("Сега")}{h("Ще стане")}</tr></thead><tbody>{r}</tbody></table>'
B['draft'] = ('8 Чернова върху Връзки', 'Чернова върху Връзки', board(shell('system', rec=False), head('Какво става, ако…', 'Същата рисунка като „Връзки“, не отделен формуляр'),
    block('8А', 'Връзки', row([btn('Беше'), btn('Сега'), btn('Чернова', True)]) + draftpic()
          + p('Хващаш края на кабела и го пускаш на друг номер. На телефон: избираш канал и „взима от“. Тръгва от истинското в момента.'), main=True),
    block('8Б', 'Какво ще стане', effects([('Зала', 'през рак 3', 'без плъгини', True), ('IEM', '14 души го чуват', 'същото', False), ('Запис', 'писта 7', 'същото', False), ('Кръг в звука', 'няма', 'няма', False)])
          + p('Силата не може да се сметне. Пише „не знам“, не гадае.', 24, MUTED), kind='new'),
    cols(block('8В', 'Промените', p('<b>1.</b> 32-ката, канал 7:<br>USB 39 става AVB 2') + row([btn('Върни'), btn('Запази')]) + p('Може няколко наведнъж, например цялата резерва по AVB.', 24, MUTED), kind='new'),
         block('8Г', 'Винаги върху истинското', p('Черновата помни само промените. Смени ли се нещо на пултовете, смята се наново.') + p('Изключен уред: с последното видяно, и пише откога е.', 24, MUTED), kind='new')),
    cols(block('8Д', 'Всичко от рисунката', p('Входове, AVB, ракове, USB, IEM, Main и Studio One.') + p('Сега се мести само входът на канал от 32-ката.', 24, MUTED), kind='new'),
         block('8Е', 'Как се прави наистина', p('На кой уред и къде се сменя. Прави го човек. Щом стане, стъпката се отбелязва сама.') + p('Черновата не изпраща нищо.', 24, MUTED), kind='new'))), 0)

def chanpath():
    pts = [('Вход', '24R 7'), ('Канал', '7'), ('AVB', '2'), ('Рак', '3'), ('USB', '39'), ('32-ката', '7'), ('Main', '')]
    s = f'<path d="M50 34H880" stroke="{NEW}" stroke-width="6"/><path d="M880 18l28 16-28 16z" fill="{NEW}"/>'
    for i, (n, v) in enumerate(pts):
        x = 50 + i * 138
        if i == 0: s += f'<circle cx="{x}" cy="34" r="13" fill="{PAPER}" stroke="{NEW}" stroke-width="6"/>'
        elif i < 6: s += f'<rect x="{x - 32}" y="12" width="64" height="44" rx="8" fill="{NEW}"/><text x="{x}" y="43" font-size="26" font-weight="700" fill="#fff" text-anchor="middle">{v}</text>'
        s += f'<text x="{x if i else 34}" y="92" font-size="24" fill="{MUTED}" text-anchor="{"middle" if i else "start"}">{v if i == 0 else n}</text>'
    return f'<svg role="img" aria-label="Пътят на канала от входа на 24R до Main" viewBox="0 0 948 100" style="display: block; width: 100%; height: auto; font-family: {FONT}">{s}</svg>'
def spark():
    v = [30, 44, 62, 58, 70, 66, 72, 40, 20, 24, 55, 68, 64, 71, 60]
    d = 'M' + ' L'.join(f'{4 + i * 28} {96 - x}' for i, x in enumerate(v))
    return f'<svg role="img" aria-label="Нивото на канала назад във времето" viewBox="0 0 400 100" style="display: block; width: 100%; height: auto"><path d="{d}" fill="none" stroke="{MUTED}" stroke-width="5" stroke-linejoin="round"/></svg>'
sheet = f'<header style="background: {PAPER}; border-bottom: 3px solid {INK}; padding: 26px 40px; display: flex; align-items: center; gap: 18px">{btn("Назад")}<span style="flex: 1 1 0; font-size: 26px; line-height: 34px; color: {MUTED}">Отваря се от нивата, връзките, търсенето, записа и проблема</span></header>'
B['channel'] = ('5 Картата на канала', 'Картата на канала', board(sheet, head('Вокал 2', 'Всичко за един канал на едно място'),
    block('5А', 'Пътят', chanpath(), 'Връзки', main=True),
    cols(block('5Б', 'Ниво', spark() + p('Сега и назад, в трите точки: 24R, вход на 32-ката, след фейдъра.'), 'Нива'),
         block('5В', 'В чий IEM е', p('Кой музикант го чува и колко силно.'), 'Връзки')),
    cols(block('5Г', 'В записа', p('Коя писта го записва, готова ли е и мълчи ли.'), 'Запис'),
         block('5Д', 'Настройки', p('Gain, 48V, gate, компресор, фейдър. Само за гледане.'), 'Параметри')),
    block('5Е', 'Какво се е случвало', p('Проблемите, промените и коментарите само за този канал.'), 'Сега, Дневник')), 0)

def phone(code, on, q1, body, broken=False):
    nav = ''.join(f'<span style="flex: 1 1 auto; padding: 8px 3px 10px; border-radius: 8px; text-align: center; font-size: 21px; line-height: 26px; font-weight: 700; background: {INK if k == on else "transparent"}; color: {PAPER if k == on else INK}">{t}</span>' for k, t in (('before', 'Преди'), ('live', 'Живо'), ('after', 'След'), ('system', 'Система')))
    top = bad(34) if broken else ok(34)
    return f'''<section style="flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; gap: 12px"><p style="margin: 0; font-size: 28px; line-height: 34px; font-weight: 700"><span style="padding: 2px 10px 4px; border-radius: 8px; background: {PAPER}">{code}</span></p>
<div style="height: 640px; box-sizing: border-box; border: 3px solid {INK}; border-radius: 30px; background: {PAPER}; display: flex; flex-direction: column; overflow: hidden"><div style="flex: 1 1 auto; padding: 24px 20px; display: flex; flex-direction: column; gap: 16px"><div style="display: flex; gap: 12px; align-items: center">{top}<h2 style="margin: 0; font-size: 30px; line-height: 36px; font-weight: 700">{q1}</h2></div>{body}</div><div style="padding: 10px 8px; border-top: 2px solid {LINE}; display: flex; gap: 2px">{nav}</div></div></section>'''
def cell(t, h=None): return f'<div style="{f"min-height: {h}px; " if h else ""}box-sizing: border-box; padding: 14px 16px; border: 2px solid {LINE}; border-radius: 12px; font-size: 26px; line-height: 33px">{t}</div>'
B['phone'] = ('6 На телефон', 'На телефон', board('', head('На телефон', 'Същите четири места, едно под друго. Не е умален компютър.'),
    cols(phone('6А', 'before', 'Готово е', cell('<b>Провери сега</b>') + cell('Звукът') + cell('Записът') + cell('Какво е различно: 2') + cell('За човека')),
         phone('6Б', 'live', 'Наред е', cell(f'<b>Нива</b><span style="display: flex; gap: 6px; margin-top: 10px">{meters([62, 48, 55, 71, 44, 66, 38], 170)}</span>') + cell('Запис 00:42:10') + cell('Темпо 72')),
         phone('6В', 'live', 'Има проблем', cell('<b>Макът не вижда 32-ката</b>') + cell('1. Включена ли е?<br>2. На място ли е кабелът?') + cell('От ръководството') + cell('Още 2 неща'), True), gap=20),
    cols(phone('6Г', 'after', 'След служба', cell('<b>Денят на една линия</b>') + cell('Проблеми') + cell('Записано') + cell('Дневник и въпроси')),
         phone('6Д', 'system', 'Системата', cell('Търси канал') + cell('Връзки: първо един канал, после цялата схема') + cell('Помощ') + cell('Версии, достъп')),
         phone('6Е', 'live', 'Вокал 2', cell('<b>Пътят</b>, отгоре надолу') + cell('Ниво') + cell('В чий IEM е') + cell('В записа')), gap=20),
    p('Името на мястото стои долу, под палеца. Предупрежденията вече не закриват разделите.', 28)), 0)

def mode(code, name, who, sees, not_, opens):
    li = lambda xs: ''.join(f'<li style="padding: 0">{i}</li>' for i in xs)
    return f'''<section style="flex: 1 1 0; min-width: 0; box-sizing: border-box; padding: 24px 24px; display: flex; flex-direction: column; gap: 16px; background: {PAPER}; border: {"3px solid " + INK if code == "7А" else "2px solid " + LINE}; border-radius: 14px"><div style="display: flex; gap: 12px; align-items: center"><span style="flex: none; padding: 2px 10px 4px; border-radius: 8px; background: {FILL}; font-size: 26px; line-height: 34px; font-weight: 700">{code}</span><h2 style="margin: 0; font-size: 36px; line-height: 42px; font-weight: 800">{name}</h2></div>{p(who, 26, MUTED)}
<h3 style="margin: 0; font-size: 26px; line-height: 32px; font-weight: 700">Вижда</h3><ul style="margin: 0; padding: 0 0 0 26px; display: flex; flex-direction: column; gap: 6px; font-size: 26px; line-height: 33px">{li(sees)}</ul>
<h3 style="margin: 0; font-size: 26px; line-height: 32px; font-weight: 700">Не вижда</h3>{p(not_)}
<div style="margin-top: auto; padding-top: 14px; border-top: 2px solid {LINE}">{p(opens, 24, MUTED)}</div></section>'''
B['modes'] = ('7 Три режима', 'Три режима', board('', head('Три режима, без акаунти', 'Режимът казва какво виждаш. Кодът казва какво може устройството.'),
    cols(mode('7А', 'Техник', 'Който е на пулта', ['четирите места', 'картата на канала', 'търсенето', 'настройките'], 'Нищо не е скрито.', 'На Мака, или с код за техник'),
         mode('7Б', 'Доброволец', 'Който помага преди и по време', ['готово ли е, с една дума', 'стъпки преди служба', 'какво да направи при проблем', 'отворен ли е микрофонът'], 'Връзки, параметри, нива по канали, дневник.', 'С код за доброволец, веднъж на телефона'),
         mode('7В', 'Музикант', 'Който свири или пее', ['Моите IEM', 'темпо от клика', 'помощ за IEM и Ableton'], 'Чуждите настройки и проблемите на системата.', 'С код за музикант, телефонът помни микса'), gap=20),
    cols(block('7Г', 'Смяна на режима', p('Мака сменя режима от „Настройки“ и показва точно каквото вижда човекът. Телефон минава нагоре само с нов код от Мака.').replace('Мака сменя режима от „Настройки“ и показва', 'Макът сменя режима от „Настройки“ и показва'), 'Устройства'),
         block('7Д', 'Моите неща', p('Мини профил за всеки: собствен IEM микс, който сам си нагласява от телефона.'), kind='later')),
    p('Екранът в залата остава както е: само състоянието, едро.', 28)), 0)

rows = [('Сега', 'Състояние, проблеми, последно', '2А, 2Д, 3Б'), ('Проверка', 'Преди служба, „сега всичко работи“', '1А, 1Б, 1Д, 1Е'), ('Нива', 'Сега и назад във времето', '2Б, 3А, 5Б'), ('Темпо', 'Клик и тапнат дилей', '2Г'),
        ('Връзки', 'Трите изгледа, режимите, IEM, чернова', '4А, 4Б, 5А, 5В, 8'), ('Параметри', 'Търсене във всичко', '4Г, 5Д'), ('Версии', 'Кое чака обновяване', '4Д'), ('Устройства', 'Телефони и кодове', '4Е'),
        ('Запис', 'Studio One, писти, записано, правила', '1В, 2В, 3В, 4В, 5Г'), ('Помощ', 'Правила и ръководства', '4В, 2А'), ('Музиканти', 'Ableton, Show, IEM', '4В'), ('Дневник', 'По дни', '3Г, 5Е'),
        ('Промени', 'Разлики и история на връзките', '1Г, 3Е'), ('Въпроси', 'Към човек и към Claude', '3Д'), ('Горната лента', 'Път, нова версия, спиране, екран', 'горе и Настройки'), ('Другите екрани', 'Доброволец, IEM, зала, вход с код', '7Б, 7В, 7Г')]
td = f'padding: 15px 18px; border-bottom: 2px solid {FILL}; font-size: 26px; line-height: 33px; text-align: left; vertical-align: top'
trs = ''.join(f'<tr><th scope="row" style="{td}; font-weight: 700">{a}</th><td style="{td}">{b}</td><td style="{td}; font-weight: 700">{c}</td></tr>' for a, b, c in rows)
th = lambda t, w: f'<th scope="col" style="width: {w}%; padding: 14px 18px; border-bottom: 3px solid {INK}; font-size: 24px; line-height: 30px; font-weight: 600; text-align: left; color: {MUTED}">{t}</th>'
B['keep'] = ('Нищо не се губи', 'Къде отива всичко налично', board('', head('Нищо не се губи', 'Всеки сегашен раздел и новото му място'),
    f'<table class="t" style="width: 100%; background: {PAPER}; border-radius: 14px"><thead><tr>{th("Сега", 23)}{th("Какво има", 47)}{th("Отива в", 30)}</tr></thead><tbody>{trs}</tbody></table>',
    p('Старите адреси продължават да отварят същото нещо.', 28)), 0)

# ---- write -----------------------------------------------------------------------------------------------------------
FONTS = '<link href="https://fonts.googleapis.com/css2?family=Sofia+Sans:wght@400;500;600;700;800&amp;display=swap" rel="stylesheet">'
STYLE = f'<style>body{{margin:0}}a{{color:{INK}}}a:hover{{color:{NEW}}}.t{{border-collapse:separate;border-spacing:0;overflow:clip}}.t tbody tr:last-child th,.t tbody tr:last-child td{{border-bottom:0!important}}</style>'
heights = json.load(open(f'{OUT}/heights.json')) if os.path.exists(f'{OUT}/heights.json') else {}
for k, (title, name, markup, fixed) in B.items():
    h = fixed or heights.get(k)
    m = markup.replace('height: @H@px', f'height: {h}px' if h else 'min-height: 100px')
    doc = f'''<!doctype html>
<html lang="bg">
<head>
<meta charset="utf-8">
<title>{name}</title>
<script src="./support.js"></script>
</head>
<body>
<x-dc>
<helmet>
{FONTS}
{STYLE}
</helmet>
{m}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{{"$preview":{{"width":{W},"height":{h or 1400}}}}}'>
class Component extends DCLogic {{
renderVals() {{
return {{}};
}}
}}
</script>
</body>
</html>
'''
    open(f'{OUT}/project/{FILES[k]}.dc.html', 'w', encoding='utf-8').write(doc)
    pv = m.replace('.dc.html"', '.html"')
    open(f'{OUT}/preview/{FILES[k]}.html', 'w', encoding='utf-8').write(f'<!doctype html><html lang="bg"><head><meta charset="utf-8"><meta name="viewport" content="width={W}"><title>{name}</title>{FONTS}{STYLE}</head><body>{pv}</body></html>')

order = ['map', 'before', 'live', 'bad', 'after', 'system', 'draft', 'channel', 'phone', 'modes', 'keep']
H_ = lambda k: B[k][3] or heights.get(k) or 1400
boards, x, y, tall = {}, 0, 0, 0
for i, k in enumerate(order):
    if i == 5: x, y, tall = 0, y + tall + 120, 0
    boards[f'{FILES[k]}.dc.html'] = {'x': x, 'y': y, 'w': W, 'h': H_(k), 'title': B[k][0], **({'is_interactive': True} if k not in ('phone', 'modes', 'keep') else {})}
    x += W + 80; tall = max(tall, H_(k))
at = __import__('datetime').datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')
json.dump({'v': 3, 'createdOnFiles': {'v': 1, 'at': at}, 'title': 'Светлина - Аудио: схема на новата подредба', 'launch': {'view': 'canvas'}, 'pages': [], 'boards': boards, 'order': [f'{FILES[k]}.dc.html' for k in order], 'notes': {}, 'designSystems': []}, open(f'{OUT}/project/canvas.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print(len(B), 'boards')
