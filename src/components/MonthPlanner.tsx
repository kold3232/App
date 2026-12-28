import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, shadow, spacing } from '../theme';

export type PlannerEvent = { id: string; day: string; time: string; title: string; kind: 'job' | 'private' };

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MAX_PER_DAY = 2;

function toIsoDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/**
 * The computer version of the business calendar: a full month planner where
 * each day shows what is booked in it, like a desktop diary. Phones keep the
 * compact month picker (components/Calendar).
 */
export function MonthPlanner({
  events,
  selectedDate,
  onSelectDate,
}: {
  events: PlannerEvent[];
  selectedDate: string;
  onSelectDate: (iso: string) => void;
}) {
  const todayIso = toIsoDate(new Date());
  const [viewMonth, setViewMonth] = useState(() => {
    const d = new Date(`${selectedDate}T12:00:00`);
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const byDay = useMemo(() => {
    const map = new Map<string, PlannerEvent[]>();
    events.forEach((e) => {
      const list = map.get(e.day) ?? [];
      list.push(e);
      map.set(e.day, list);
    });
    map.forEach((list) => list.sort((a, b) => a.time.localeCompare(b.time)));
    return map;
  }, [events]);

  // Always six full weeks, so the grid does not jump in height between months.
  const cells = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const offset = (first.getDay() + 6) % 7;
    const start = new Date(first.getFullYear(), first.getMonth(), 1 - offset);
    return Array.from({ length: 42 }, (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i));
  }, [viewMonth]);

  const monthLabel = viewMonth.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const shiftMonth = (by: number) => setViewMonth((m) => new Date(m.getFullYear(), m.getMonth() + by, 1));
  const goToday = () => {
    const now = new Date();
    setViewMonth(new Date(now.getFullYear(), now.getMonth(), 1));
    onSelectDate(todayIso);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.toolbar}>
        <Text style={styles.month}>{monthLabel}</Text>
        <View style={styles.toolbarButtons}>
          <Pressable style={styles.todayButton} onPress={goToday}>
            <Text style={styles.todayText}>Today</Text>
          </Pressable>
          <Pressable style={styles.navButton} onPress={() => shiftMonth(-1)} accessibilityLabel="Previous month">
            <Ionicons name="chevron-back" size={18} color={colors.primary} />
          </Pressable>
          <Pressable style={styles.navButton} onPress={() => shiftMonth(1)} accessibilityLabel="Next month">
            <Ionicons name="chevron-forward" size={18} color={colors.primary} />
          </Pressable>
        </View>
      </View>

      <View style={styles.weekRow}>
        {WEEKDAYS.map((w) => (
          <Text key={w} style={styles.weekday}>
            {w}
          </Text>
        ))}
      </View>

      <View style={styles.grid}>
        {cells.map((date) => {
          const iso = toIsoDate(date);
          const inMonth = date.getMonth() === viewMonth.getMonth();
          const isToday = iso === todayIso;
          const isSelected = iso === selectedDate;
          const dayEvents = byDay.get(iso) ?? [];
          const weekend = date.getDay() === 0 || date.getDay() === 6;
          return (
            <Pressable
              key={iso}
              onPress={() => onSelectDate(iso)}
              style={(state) => [
                styles.cell,
                weekend && styles.cellWeekend,
                !inMonth && styles.cellOutside,
                (state as { hovered?: boolean }).hovered && styles.cellHover,
                isSelected && styles.cellSelected,
              ]}
            >
              <View style={[styles.dateBadge, isToday && styles.dateBadgeToday]}>
                <Text style={[styles.dateText, !inMonth && styles.dateTextOutside, isToday && styles.dateTextToday]}>
                  {date.getDate()}
                </Text>
              </View>
              {dayEvents.slice(0, MAX_PER_DAY).map((e) => (
                <View key={e.id} style={[styles.event, e.kind === 'job' ? styles.eventJob : styles.eventPrivate]}>
                  <Text style={[styles.eventTime, e.kind === 'job' ? styles.eventTextJob : styles.eventTextPrivate]}>
                    {e.time}
                  </Text>
                  <Text
                    numberOfLines={1}
                    style={[styles.eventText, e.kind === 'job' ? styles.eventTextJob : styles.eventTextPrivate]}
                  >
                    {e.title}
                  </Text>
                </View>
              ))}
              {dayEvents.length > MAX_PER_DAY && (
                <Text style={styles.more}>+{dayEvents.length - MAX_PER_DAY} more</Text>
              )}
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legend}>
        <View style={[styles.legendDot, { backgroundColor: colors.accentGradientStart }]} />
        <Text style={styles.legendText}>RockServ job</Text>
        <View style={[styles.legendDot, { backgroundColor: colors.borderStrong, marginLeft: spacing.md }]} />
        <Text style={styles.legendText}>Your own</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, ...shadow.card },
  toolbar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.md },
  month: { fontSize: 20, fontWeight: '800', color: colors.primary },
  toolbarButtons: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  todayButton: {
    paddingHorizontal: 14,
    height: 34,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.border,
    justifyContent: 'center',
  },
  todayText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  navButton: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekRow: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, paddingBottom: 6 },
  weekday: { width: `${100 / 7}%`, fontSize: 12, fontWeight: '700', color: colors.textMuted, paddingLeft: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderLeftWidth: 1, borderLeftColor: colors.border },
  cell: {
    width: `${100 / 7}%`,
    minHeight: 104,
    padding: 6,
    gap: 3,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  cellWeekend: { backgroundColor: '#FAFBFD' },
  cellOutside: { backgroundColor: '#F8FAFC' },
  cellHover: { backgroundColor: '#F1F5FF' },
  cellSelected: { backgroundColor: colors.infoBg },
  dateBadge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  dateBadgeToday: { backgroundColor: colors.primary },
  dateText: { fontSize: 13, fontWeight: '700', color: colors.text },
  dateTextOutside: { color: colors.textFaint },
  dateTextToday: { color: colors.textInverse },
  event: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3, borderLeftWidth: 3 },
  eventJob: { backgroundColor: '#E0EAFF', borderLeftColor: colors.accentGradientStart },
  eventPrivate: { backgroundColor: colors.surfaceAlt, borderLeftColor: colors.borderStrong },
  eventText: { fontSize: 11.5, fontWeight: '600' },
  eventTextJob: { color: colors.info },
  eventTextPrivate: { color: colors.slate700 },
  eventTime: { fontSize: 10.5, fontWeight: '800', opacity: 0.75 },
  more: { fontSize: 11, color: colors.textMuted, fontWeight: '700', paddingLeft: 4 },
  legend: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.md, gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 3 },
  legendText: { fontSize: 12, color: colors.textMuted },
});
