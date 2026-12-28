import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Button, Card, EmptyState, StatusBadge } from '../../components/ui';
import { Screen } from '../../components/Screen';
import { ChatModal } from '../../components/ChatModal';
import { JobMoneyRows, useJobMoney } from '../../components/JobMoneyRows';
import { useApp } from '../../context/AppContext';
import { ServiceRequest } from '../../types';
import { colors, radius, shadow, spacing } from '../../theme';
import { confirmAction, notify } from '../../utils/alert';
import { formatMoney } from '../../utils/money';

const DAY = 24 * 60 * 60 * 1000;
const waiting = (r: ServiceRequest) => !!r.shareAskedAt && !r.shareSettledAt && !r.cancelledAt;

export default function AdminCasesScreen() {
  const { requests, refreshRequests, askForFairShare, settleJob } = useApp();
  const figures = useJobMoney(requests);
  const [settlingId, setSettlingId] = useState<string | null>(null);
  const [keep, setKeep] = useState('');
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState('');
  const [openCaseId, setOpenCaseId] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      refreshRequests();
    }, [refreshRequests])
  );

  async function handleAsk(r: ServiceRequest) {
    setSaving(true);
    const { error } = await askForFairShare(r.id);
    setSaving(false);
    if (error) notify('Could not save', error);
    else notify('The 7 days have started', `${r.companyName} and the customer have been told.`);
  }

  function handleSettle(r: ServiceRequest) {
    const amount = parseFloat(keep.replace(/[£,\s]/g, ''));
    if (Number.isNaN(amount) || amount < 0) {
      notify('Enter an amount', 'Type what the business keeps, or 0 to refund everything.');
      return;
    }
    confirmAction(
      amount === 0 ? 'Refund everything?' : `${r.companyName} is paid ${formatMoney(amount)}?`,
      amount === 0
        ? 'The customer gets back all they have paid and the job is cancelled. This cannot be undone.'
        : 'Anything the customer has paid above that goes back to their card. If they have paid less, they are asked for the rest. This cannot be undone.',
      'Settle',
      async () => {
        setSaving(true);
        const { error, refunded, due } = await settleJob(r.id, amount);
        setSaving(false);
        if (error) {
          notify('Not settled', error);
          return;
        }
        setSettlingId(null);
        setKeep('');
        notify('Settled', refunded ? `${formatMoney(refunded)} is going back to the customer.` : due ? `The customer has been asked to pay ${formatMoney(due)}.` : 'Both sides have been told.');
      }
    );
  }

  const openCase = requests.find((r) => r.id === openCaseId) ?? null;

  const cases = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q.length === 0
      ? requests
      : requests.filter((r) => {
          if (String(r.caseNumber).includes(q)) return true;
          // Admins can read the contact table, so a search here should reach
          // the real name and phone number, not just the masked display name.
          const haystack = [r.customerName, r.companyName, r.contact?.name, r.contact?.phone]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          return haystack.includes(q);
        });
    // The ones with a clock on them first.
    return [...list].sort((a, b) => Number(waiting(b)) - Number(waiting(a)) || b.caseNumber - a.caseNumber);
  }, [requests, query]);

  return (
    <Screen style={styles.container}>
      <FlatList
        data={cases}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <Text style={styles.title}>Cases</Text>
            <Text style={styles.subtitle}>{cases.length} shown · every customer↔business chat on the platform</Text>
            <TextInput
              style={styles.search}
              value={query}
              onChangeText={setQuery}
              placeholder="Search by case number, customer, or business..."
              placeholderTextColor={colors.textFaint}
              selectionColor={colors.primary}
            />
          </View>
        }
        ListEmptyComponent={<EmptyState icon="chatbubbles-outline" title="No cases found" subtitle="Try a different search." />}
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
        renderItem={({ item }) => (
          <Pressable onPress={() => setOpenCaseId(item.id)}>
            {({ pressed }) => (
              <Card style={pressed && styles.cardPressed}>
                <View style={styles.row}>
                  <Text style={styles.caseNumber}>Case #{item.caseNumber}</Text>
                  <StatusBadge status={item.cancelledAt ? 'cancelled' : item.status} />
                </View>
                <Text style={styles.parties}>{item.contact?.name ?? item.customerName} ↔ {item.companyName}</Text>
                <Text style={styles.category}>{item.categoryName} · {item.type === 'instant' ? 'Instant booking' : 'Quote request'}</Text>
                {item.contact && (
                  <Text style={styles.contact}>
                    {item.contact.phone} · {item.contact.address}
                  </Text>
                )}
                <Text style={styles.contact}>
                  Business sees: {item.area || 'no area given'}
                  {item.quoteAccepted ? ' · full contact unlocked' : ' · contact still masked'}
                </Text>
                <Text style={styles.date}>{new Date(item.createdAt).toLocaleString()}</Text>
                <JobMoneyRows money={figures.get(item.id)} finished={item.status === 'completed'} />
                {item.quoteAccepted && !item.cancelledAt && !item.shareSettledAt && item.status !== 'declined' && (
                  <View style={styles.settle}>
                    {waiting(item) && (
                      <Text style={styles.clock}>
                        {(() => {
                          const left = Math.ceil((new Date(item.shareAskedAt!).getTime() + 7 * DAY - Date.now()) / DAY);
                          return left > 0
                            ? `Customer is cancelling. The business has ${left} day${left === 1 ? '' : 's'} left to say what is fair.`
                            : 'The 7 days are up. If the business has not answered, settle at £0.';
                        })()}
                      </Text>
                    )}
                    {settlingId === item.id ? (
                      <>
                        <Text style={styles.contact}>
                          They agreed to {formatMoney(item.quotedAmount ?? 0)}. How much of it does the business keep?
                        </Text>
                        <TextInput
                          style={styles.keep}
                          value={keep}
                          onChangeText={setKeep}
                          placeholder="0 refunds everything"
                          placeholderTextColor={colors.textFaint}
                          selectionColor={colors.primary}
                          keyboardType="decimal-pad"
                        />
                        <View style={styles.settleRow}>
                          <View style={{ flex: 1 }}>
                            <Button title="Back" variant="outline" onPress={() => setSettlingId(null)} />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Button title="Settle" onPress={() => handleSettle(item)} loading={saving} />
                          </View>
                        </View>
                      </>
                    ) : (
                      <View style={styles.settleRow}>
                        {!item.shareAskedAt && item.status !== 'completed' && (
                          <Pressable onPress={() => handleAsk(item)} disabled={saving} hitSlop={8}>
                            <Text style={styles.link}>Customer is cancelling</Text>
                          </Pressable>
                        )}
                        <Pressable
                          onPress={() => {
                            setKeep('');
                            setSettlingId(item.id);
                          }}
                          hitSlop={8}
                        >
                          <Text style={styles.link}>Settle this job</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                )}
              </Card>
            )}
          </Pressable>
        )}
      />
      {openCase && (
        <ChatModal
          visible={!!openCase}
          onClose={() => setOpenCaseId(null)}
          request={openCase}
          perspective="business"
          readOnly
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surfaceAlt },
  list: { padding: spacing.lg, paddingBottom: spacing.xl * 2 },
  header: { marginBottom: spacing.md },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 13, color: colors.textMuted, marginTop: 2 },
  search: {
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    fontSize: 14,
    color: colors.text,
    marginTop: spacing.md,
    ...shadow.card,
  },
  cardPressed: { opacity: 0.85 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  caseNumber: { fontSize: 16, fontWeight: '700', color: colors.text },
  parties: { fontSize: 13.5, color: colors.text, marginTop: 6, fontWeight: '600' },
  category: { fontSize: 12, color: colors.primary, fontWeight: '700', marginTop: 4 },
  contact: { fontSize: 11.5, color: colors.textMuted, marginTop: 4 },
  settle: { marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border, gap: spacing.sm },
  settleRow: { flexDirection: 'row', gap: spacing.md },
  clock: { fontSize: 12.5, fontWeight: '700', color: colors.danger },
  link: { fontSize: 13, fontWeight: '700', color: colors.primary, textDecorationLine: 'underline' },
  keep: { backgroundColor: colors.surfaceAlt, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, padding: spacing.sm, fontSize: 14, color: colors.text },
  date: { fontSize: 11, color: colors.textMuted, marginTop: 6 },
});
