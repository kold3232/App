import { useNavigation } from '@react-navigation/native';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Switch, Text, useWindowDimensions, View } from 'react-native';
import { Button, Card, Select } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { useFormWidth } from '../../lib/layout';
import { colors, spacing } from '../../theme';
import { notify } from '../../utils/alert';
import { ALL_DAY, clock, DAY_NAMES, OpeningHours } from '../../utils/openingHours';

const WORKING_DAY: [number, number] = [540, 1020];
// What the form starts from. Nothing is shown to customers until it is saved.
const USUAL_WEEK: OpeningHours = [WORKING_DAY, WORKING_DAY, WORKING_DAY, WORKING_DAY, WORKING_DAY, null, null];
const TIMES = Array.from({ length: 49 }, (_, i) => i * 30);
const switchColors = { false: colors.border, true: colors.primary };

export default function OpeningHoursScreen() {
  const { myOpeningHours, refreshMyOpeningHours } = useApp();
  const [problem, setProblem] = useState<string>();
  const load = useCallback(() => {
    setProblem(undefined);
    refreshMyOpeningHours().then(({ error }) => setProblem(error));
  }, [refreshMyOpeningHours]);
  const known = myOpeningHours !== undefined;
  useEffect(() => {
    if (!known) load();
  }, [known, load]);
  // Starting from the usual week while the saved one is still on its way would
  // invite the business to save over it.
  if (myOpeningHours === undefined) {
    return (
      <View style={[styles.page, { padding: spacing.lg, gap: spacing.md }]}>
        {problem ? (
          <>
            <Text style={styles.intro}>Could not load your hours. {problem}</Text>
            <Button title="Try again" onPress={load} />
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </View>
    );
  }
  return <HoursForm saved={myOpeningHours} />;
}

function HoursForm({ saved }: { saved: OpeningHours | null }) {
  const formWidth = useFormWidth();
  // A phone has no room for "Wednesday" beside a switch and two times.
  const shortNames = useWindowDimensions().width < 480;
  const navigation = useNavigation();
  const { saveOpeningHours } = useApp();
  const savedAllDay = !!saved && saved.every((d) => d && d[0] === 0 && d[1] === ALL_DAY);
  const [allDay, setAllDay] = useState(savedAllDay);
  const [week, setWeek] = useState<OpeningHours>(saved && !savedAllDay ? saved : USUAL_WEEK);
  const [saving, setSaving] = useState(false);

  const setDay = (index: number, day: [number, number] | null) => setWeek((w) => w.map((d, i) => (i === index ? day : d)));

  async function save() {
    setSaving(true);
    const { error } = await saveOpeningHours(allDay ? DAY_NAMES.map((): [number, number] => [0, ALL_DAY]) : week);
    setSaving(false);
    if (error) notify('Hours not saved', error);
    else navigation.goBack();
  }

  return (
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, formWidth]}>
        <Text style={styles.intro}>
          Customers see when you're open, so they know when to expect a reply. They can still send you requests when
          you're closed.
        </Text>
        {!allDay && (
          <Card>
            {week.map((day, i) => (
              <View key={DAY_NAMES[i]} style={[styles.row, i > 0 && styles.divider]}>
                <Switch
                  value={!!day}
                  onValueChange={(on) => setDay(i, on ? WORKING_DAY : null)}
                  trackColor={switchColors}
                  accessibilityLabel={`Open on ${DAY_NAMES[i]}`}
                />
                <Text style={[styles.day, !day && { color: colors.textFaint }]} numberOfLines={1}>{shortNames ? DAY_NAMES[i].slice(0, 3) : DAY_NAMES[i]}</Text>
                {day ? (
                  <View style={styles.times}>
                    <Time
                      title={`${DAY_NAMES[i]}: opens at`}
                      value={day[0]}
                      options={TIMES.slice(0, -1)}
                      // Keep closing after opening, whichever is changed.
                      onChange={(open) => setDay(i, [open, day[1] > open ? day[1] : Math.min(open + 60, ALL_DAY)])}
                    />
                    <Text style={styles.to}>to</Text>
                    <Time
                      title={`${DAY_NAMES[i]}: closes at`}
                      value={day[1]}
                      options={TIMES.filter((t) => t > day[0])}
                      onChange={(close) => setDay(i, [day[0], close])}
                    />
                  </View>
                ) : (
                  <Text style={styles.closed}>Closed</Text>
                )}
              </View>
            ))}
          </Card>
        )}
        <Card>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.allDay}>Open 24 hours, every day</Text>
              <Text style={styles.hint}>Only turn this on if you answer at night too.</Text>
            </View>
            <Switch value={allDay} onValueChange={setAllDay} trackColor={switchColors} accessibilityLabel="Open 24 hours, every day" />
          </View>
        </Card>
        <Button title={saving ? 'Saving...' : 'Save hours'} onPress={save} disabled={saving} />
    </ScrollView>
  );
}

function Time({ title, value, options, onChange }: { title: string; value: number; options: number[]; onChange: (minute: number) => void }) {
  return <Select compact title={title} value={clock(value)} options={options.map(clock)} onSelect={(label) => onChange(options.find((m) => clock(m) === label)!)} />;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.lg, paddingBottom: spacing.xl * 2, gap: spacing.md },
  intro: { fontSize: 14, color: colors.textMuted, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 54, gap: 8 },
  divider: { borderTopWidth: 1, borderTopColor: colors.border },
  day: { flex: 1, fontSize: 14, fontWeight: '600', color: colors.text },
  times: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  to: { fontSize: 13, color: colors.textMuted },
  closed: { fontSize: 14, color: colors.textFaint },
  allDay: { fontSize: 14, fontWeight: '700', color: colors.text },
  hint: { fontSize: 12.5, color: colors.textMuted, marginTop: 3, lineHeight: 17 },
});
