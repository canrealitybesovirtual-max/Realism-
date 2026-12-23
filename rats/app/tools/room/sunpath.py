"""Sun position by clock hour. Same numbers as src/render/daylight.ts: latitude 47 N, mid May, solar noon 12:20,
the window wall (+X) faces compass 262 (just south of west), so the sun enters from early afternoon to sunset."""
import math

LAT, DECL, NOON, FACING = math.radians(47), math.radians(18.5), 12.33, 262.0


def sun_direction(hour):
    h = math.radians((hour - NOON) * 15)
    alt = math.asin(math.sin(LAT) * math.sin(DECL) + math.cos(LAT) * math.cos(DECL) * math.cos(h))
    az = math.atan2(math.sin(h), math.cos(h) * math.sin(LAT) - math.tan(DECL) * math.cos(LAT)) + math.pi  # from north, clockwise
    a = az - math.radians(FACING)
    return (math.cos(alt) * math.cos(a), math.sin(alt), math.cos(alt) * math.sin(a))


if __name__ == '__main__':
    for i in range(10, 45):
        t = i / 2
        d = sun_direction(t)
        print(t, 'alt %.1f' % math.degrees(math.asin(d[1])), 'off window normal %.1f' % math.degrees(math.atan2(d[2], d[0])), 'into window', d[0] > 0 and d[1] > 0)
