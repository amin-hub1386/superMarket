# -*- coding: utf-8 -*-
"""تقویم شمسی سمت سرور — همان الگوریتم فرانت‌اند."""
import datetime


def _div(a, b):
    return a // b


def g2j(gy, gm, gd):
    gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334]
    jy = 0 if gy <= 1600 else 979
    gy -= 621 if gy <= 1600 else 1600
    gy2 = gy + 1 if gm > 2 else gy
    days = 365 * gy + _div(gy2 + 3, 4) - _div(gy2 + 99, 100) + _div(gy2 + 399, 400) - 80 + gd + gdm[gm - 1]
    jy += 33 * _div(days, 12053)
    days %= 12053
    jy += 4 * _div(days, 1461)
    days %= 1461
    if days > 365:
        jy += _div(days - 1, 365)
        days = (days - 1) % 365
    jm = 1 + _div(days, 31) if days < 186 else 7 + _div(days - 186, 30)
    jd = 1 + (days % 31 if days < 186 else (days - 186) % 30)
    return jy, jm, jd


def j2g(jy, jm, jd):
    gy = 621 if jy <= 979 else 1600
    jy2 = jy - (0 if jy <= 979 else 979)
    days = 365 * jy2 + _div(jy2, 33) * 8 + _div((jy2 % 33) + 3, 4) + 78 + jd + ((jm - 1) * 31 if jm < 7 else (jm - 7) * 30 + 186)
    gy += 400 * _div(days, 146097)
    days %= 146097
    if days > 36524:
        gy += 100 * _div(days - 1, 36524)
        days = (days - 1) % 36524
        if days >= 365:
            days += 1
    gy += 4 * _div(days, 1461)
    days %= 1461
    gy += _div(days, 365)
    days %= 365
    gd = days + 1
    leap = (gy % 4 == 0 and gy % 100 != 0) or gy % 400 == 0
    sal = [0, 31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
    gm = 1
    while gm <= 12 and gd > sal[gm]:
        gd -= sal[gm]
        gm += 1
    return gy, gm, gd


def today_jstr():
    d = datetime.date.today()
    jy, jm, jd = g2j(d.year, d.month, d.day)
    return f'{jy}-{jm:02d}-{jd:02d}'


def jstr_to_date(s):
    y, m, d = [int(x) for x in s.split('-')]
    gy, gm, gd = j2g(y, m, d)
    return datetime.date(gy, gm, gd)


def jstr_add_days(s, days):
    g = jstr_to_date(s) + datetime.timedelta(days=days)
    jy, jm, jd = g2j(g.year, g.month, g.day)
    return f'{jy}-{jm:02d}-{jd:02d}'


def days_until_jalali(s):
    """تعداد روز تا تاریخ شمسی — منفی یعنی گذشته."""
    if not s:
        return None
    try:
        return (jstr_to_date(s) - datetime.date.today()).days
    except (ValueError, IndexError):
        return None
