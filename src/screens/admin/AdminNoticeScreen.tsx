import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Card, EmptyState, SectionLabel } from '../../components/ui';
import { useApp } from '../../context/AppContext';
import { useIsDesktop } from '../../lib/layout';
import {
  CustomerCounts,
  CustomerGroup,
  fetchCustomerCounts,
  fetchNoticeAudience,
  fetchSentNotices,
  newNoticeId,
  NOTICE_BODY_MAX,
  NOTICE_STOP_LINE,
  NOTICE_TITLE_MAX,
  NoticeBusiness,
  NoticeKind,
  sendNotice,
  SentNotice,
} from '../../lib/notices';
import { colors, radius, shadow, spacing } from '../../theme';
import { notify } from '../../utils/alert';

const NO_CATEGORY = '';
const SEARCH_FROM = 8;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const businesses = (n: number) => plural(n, 'business', 'businesses');
const customers = (n: number) => plural(n, 'customer', 'customers');
/** "6 businesses and 240 customers", leaving out whichever there are none of. */
const people = (b: number, c: number) => [b > 0 && businesses(b), c > 0 && customers(c)].filter(Boolean).join(' and ');
const reachedText = (b: number, bAll: number, c: number, cAll: number) =>
  [bAll > 0 && `${b} of ${businesses(bAll)}`, cAll > 0 && `${c} of ${customers(cAll)}`].filter(Boolean).join(' and ');

const GROUPS: { id: CustomerGroup; label: string }[] = [
  { id: 'all', label: 'All customers' },
  { id: 'asked', label: 'Have asked for a job' },
  { id: 'new', label: 'Have not asked for one yet' },
];

/** Write a notification and push it to businesses, customers or both. */
export default function AdminNoticeScreen() {
  const { categories } = useApp();
  const isDesktop = useIsDesktop();
  const insets = useSafeAreaInsets();
  const [kind, setKind] = useState<NoticeKind>('news');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<NoticeBusiness[] | null>(null);
  const [allCounts, setCounts] = useState<CustomerCounts | null>(null);
  // Customers are off until asked for, so a note meant for businesses never
  // reaches them by accident.
  const [toBusinesses, setToBusinesses] = useState(true);
  const [toCustomers, setToCustomers] = useState(false);
  const [group, setGroup] = useState<CustomerGroup>('all');
  const [history, setHistory] = useState<SentNotice[] | null>(null);
  const [failed, setFailed] = useState(false);
  // Who has been left out, so a business approved while this is open is in.
  const [left, setLeft] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  const [reviewing, setReviewing] = useState(false);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState('');
  const noticeId = useRef<string | null>(null);
  const busy = useRef(false);

  const load = useCallback(async () => {
    const [found, buyers, sent] = await Promise.all([fetchNoticeAudience(), fetchCustomerCounts(), fetchSentNotices()]);
    setFailed(!found || !buyers || !sent);
    if (found) setAudience(found);
    if (buyers) setCounts(buyers);
    if (sent) setHistory(sent);
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  // For an offer, only the ones who have agreed to offers are here at all.
  const all = useMemo(() => (audience ?? []).filter((b) => kind === 'news' || b.offers), [audience, kind]);
  const counts = allCounts?.[kind];
  const shownBody = kind === 'offer' && body.trim() ? `${body.trim()}\n${NOTICE_STOP_LINE}` : body;
  const chosen = all.filter((b) => !left.has(b.id));
  const withPhone = chosen.filter((b) => b.hasPhone);
  const noPhone = chosen.filter((b) => !b.hasPhone);

  // What will really go. Somebody who is both a business and a customer is
  // counted as a business, and the server sends to them once.
  const phonesB = toBusinesses ? withPhone.length : 0;
  const missedB = toBusinesses ? noPhone : [];
  const alsoBusiness = toBusinesses ? chosen.filter((b) => b.customerGroup && (group === 'all' || b.customerGroup === group)) : [];
  const customersIn = toCustomers && counts ? counts[group].people - alsoBusiness.length : 0;
  const phonesC = toCustomers && counts ? counts[group].withPhone - alsoBusiness.filter((b) => b.hasPhone).length : 0;
  const goesTo = people(phonesB, phonesC);

  const groups = useMemo(() => {
    const byCategory = new Map<string, string[]>();
    all.forEach((b) =>
      (b.categoryIds.length ? b.categoryIds : [NO_CATEGORY]).forEach((c) => byCategory.set(c, [...(byCategory.get(c) ?? []), b.id]))
    );
    const nameOf = (id: string) => (id === NO_CATEGORY ? 'No category' : categories.find((c) => c.id === id)?.name ?? id);
    return [...byCategory].map(([id, ids]) => ({ id, name: nameOf(id), ids })).sort((a, b) => a.name.localeCompare(b.name));
  }, [all, categories]);
  const groupName = (id: string) => groups.find((g) => g.id === id)?.name ?? id;

  const q = query.trim().toLowerCase();
  const shown = all.filter((b) => !q || b.name.toLowerCase().includes(q));

  function put(ids: string[], isIn: boolean) {
    setLeft((now) => {
      const next = new Set(now);
      ids.forEach((id) => (isIn ? next.delete(id) : next.add(id)));
      return next;
    });
  }

  function review() {
    setProblem('');
    noticeId.current ??= newNoticeId();
    setReviewing(true);
  }

  async function send() {
    // The button goes grey a moment after the first tap, not at once.
    if (busy.current || !noticeId.current) return;
    busy.current = true;
    setSending(true);
    setProblem('');
    const result = await sendNotice(noticeId.current, kind, title.trim(), body.trim(), toBusinesses ? chosen.map((b) => b.id) : [], toCustomers ? group : null);
    busy.current = false;
    setSending(false);
    if (result.kind === 'error') {
      if (result.newId) noticeId.current = newNoticeId();
      setProblem(result.message);
      void load();
      return;
    }
    noticeId.current = null;
    setReviewing(false);
    setTitle('');
    setBody('');
    setToCustomers(false);
    setKind('news');
    void load();
    if (result.kind === 'already') notify('Already sent', 'This one had already gone out, so it was not sent again. It is in the list of sent notifications.');
    else if (result.unsure) notify('Partly sent', 'Some phones gave no answer, so they may not have got it. Do not send it again straight away.');
    else notify('Sent', `It went to ${reachedText(result.reached.businesses, result.businesses, result.reached.customers, result.customers)}.`);
  }

  const ready = !!title.trim() && !!body.trim() && phonesB + phonesC > 0;
  const missing = !title.trim() || !body.trim() ? 'Write a title and a message first.' : phonesB + phonesC === 0 ? 'Pick somebody with phone alerts.' : '';

  const write = (
    <>
      <View style={styles.kinds}>
        {([['news', 'App news'], ['offer', 'Offer']] as const).map(([id, label]) => (
          <Pressable
            key={id}
            onPress={() => setKind(id)}
            accessibilityRole="radio"
            aria-checked={kind === id}
            accessibilityLabel={label}
            style={[styles.kind, kind === id && styles.kindOn]}
          >
            <Ionicons name={kind === id ? 'radio-button-on' : 'radio-button-off'} size={22} color={kind === id ? colors.info : colors.textFaint} />
            <Text style={styles.kindText}>{label}</Text>
          </Pressable>
        ))}
      </View>
      <Card>
        <Text style={styles.label}>Title</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          maxLength={NOTICE_TITLE_MAX}
          placeholder="e.g. RockServ opens on Friday"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Title"
        />
        <Text style={styles.count}>{title.length} of {NOTICE_TITLE_MAX}</Text>
        <Text style={styles.label}>Message</Text>
        <TextInput
          style={[styles.input, styles.message]}
          value={body}
          onChangeText={setBody}
          maxLength={NOTICE_BODY_MAX}
          multiline
          placeholder="What they need to know, and what to do"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Message"
        />
        <Text style={styles.count}>{body.length} of {NOTICE_BODY_MAX}</Text>
        <View style={styles.rule}>
          <Ionicons name="information-circle-outline" size={17} color={colors.textMuted} />
          <Text style={styles.ruleText}>
            {kind === 'offer'
              ? 'Only goes to people who have said yes to offers. It ends with how to turn them off.'
              : 'Changes to the app, the terms or how bookings work, and things to do. Anything that sells, like a discount or a nudge to book, has to go as an offer.'}
          </Text>
        </View>
      </Card>
      <SectionLabel>On their phone</SectionLabel>
      <Banner title={title} body={shownBody} />
    </>
  );

  const kinds = (
    <View style={styles.kinds}>
      {[
        { label: 'Businesses', on: toBusinesses, set: setToBusinesses },
        { label: 'Customers', on: toCustomers, set: setToCustomers },
      ].map((k) => (
        <Pressable
          key={k.label}
          onPress={() => k.set(!k.on)}
          accessibilityRole="checkbox"
          aria-checked={k.on}
          accessibilityLabel={k.label}
          style={[styles.kind, k.on && styles.kindOn]}
        >
          <Ionicons name={k.on ? 'checkbox' : 'square-outline'} size={22} color={k.on ? colors.info : colors.textFaint} />
          <Text style={styles.kindText}>{k.label}</Text>
        </Pressable>
      ))}
    </View>
  );

  const buyers = counts && (
    <Card>
      <Text style={styles.whoCount}>{customers(counts[group].people)}</Text>
      <Text style={styles.hint}>
        {counts[group].withPhone} with phone alerts, {counts[group].people - counts[group].withPhone} without.
      </Text>
      <View style={{ height: spacing.sm }} />
      {GROUPS.map((g) => (
        <Pressable
          key={g.id}
          onPress={() => setGroup(g.id)}
          accessibilityRole="radio"
          aria-checked={group === g.id}
          accessibilityLabel={g.label}
          style={styles.row}
        >
          <Ionicons name={group === g.id ? 'radio-button-on' : 'radio-button-off'} size={22} color={group === g.id ? colors.info : colors.textFaint} />
          <Text style={[styles.rowName, { flex: 1 }]}>{g.label}</Text>
          <Text style={styles.hint}>{counts[g.id].people}</Text>
        </Pressable>
      ))}
    </Card>
  );

  const list = all.length === 0 ? (
    <Card>
      <Text style={styles.hint}>{kind === 'offer' ? 'No business has said yes to offers yet.' : 'No approved businesses yet.'}</Text>
    </Card>
  ) : (
    <Card>
      <View style={styles.whoHead}>
        <View style={{ flex: 1 }}>
          <Text style={styles.whoCount}>{chosen.length === all.length ? `All ${businesses(all.length)}` : `${chosen.length} of ${businesses(all.length)}`}</Text>
          <Text style={styles.hint}>
            {noPhone.length === 0 ? 'All of them have phone alerts.' : `${withPhone.length} with phone alerts, ${noPhone.length} without.`}
          </Text>
        </View>
        <Pressable
          onPress={() => put(all.map((b) => b.id), chosen.length !== all.length)}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={styles.link}>{chosen.length === all.length ? 'Untick all' : 'Tick all'}</Text>
        </Pressable>
      </View>

      {groups.length > 1 && (
        <>
          <Text style={styles.label}>By category</Text>
          <View style={styles.wrap}>
            {groups.map((g) => {
              const on = g.ids.filter((id) => !left.has(id)).length;
              const state = on === g.ids.length ? 'all' : on === 0 ? 'none' : 'some';
              return (
                <Pressable
                  key={g.id}
                  onPress={() => put(g.ids, state !== 'all')}
                  accessibilityRole="checkbox"
                  aria-checked={state === 'some' ? 'mixed' : state === 'all'}
                  accessibilityLabel={g.name}
                  style={[styles.cat, state === 'all' && styles.catOn, state === 'some' && styles.catSome]}
                >
                  <Text style={[styles.catText, state === 'all' && { color: colors.textInverse }]}>
                    {g.name} · {state === 'some' ? `${on} of ${g.ids.length}` : g.ids.length}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      )}

      <Text style={styles.label}>One by one</Text>
      {all.length > SEARCH_FROM && (
        <TextInput
          style={[styles.input, { marginBottom: spacing.sm }]}
          value={query}
          onChangeText={setQuery}
          placeholder="Search by business name"
          placeholderTextColor={colors.textFaint}
          accessibilityLabel="Search by business name"
        />
      )}
      {shown.length === 0 && <Text style={styles.hint}>No business with that name.</Text>}
      {shown.map((b) => {
        const on = !left.has(b.id);
        return (
          <Pressable
            key={b.id}
            onPress={() => put([b.id], !on)}
            accessibilityRole="checkbox"
            aria-checked={on}
            accessibilityLabel={b.name}
            style={styles.row}
          >
            <Ionicons name={on ? 'checkbox' : 'square-outline'} size={22} color={on ? colors.info : colors.textFaint} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.rowName, !on && { color: colors.textMuted }]}>{b.name}</Text>
              {b.categoryIds.length > 0 && <Text style={styles.hint}>{b.categoryIds.map(groupName).join(', ')}</Text>}
            </View>
            {!b.hasPhone && <Text style={styles.noPhone}>No phone alerts</Text>}
          </Pressable>
        );
      })}
    </Card>
  );

  const who = (
    <>
      {kinds}
      {toCustomers && buyers}
      {toBusinesses && list}
    </>
  );

  const sent = history && history.length > 0 && (
    <>
      <SectionLabel>Sent before</SectionLabel>
      <Card>
        {history.map((n, i) => (
          <View key={n.id} style={[styles.sentRow, i > 0 && styles.sentBorder]}>
            <Text style={styles.rowName}>{n.title}{n.kind === 'offer' ? ' (offer)' : ''}</Text>
            <Text style={styles.sentBody}>{n.body}</Text>
            <Text style={[styles.hint, n.outcome !== 'sent' && { color: colors.danger }]}>
              {n.outcome === 'sent'
                ? `Reached ${reachedText(n.reached, n.businesses, n.customersReached, n.customers)}`
                : n.outcome === 'failed'
                  ? 'Did not reach any phones'
                  : `Not finished. Reached ${reachedText(n.reached, n.businesses, n.customersReached, n.customers)} for certain`}
            </Text>
            <Text style={styles.hint}>
              {new Date(n.sentAt).toLocaleString('en-GB', { timeZone: 'Europe/Gibraltar', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              {n.sentBy ? ` · ${n.sentBy}` : ''}
            </Text>
          </View>
        ))}
      </Card>
    </>
  );

  if (failed && (!audience || !allCounts)) {
    return (
      <View style={styles.page}>
        <EmptyState icon="cloud-offline-outline" title="Could not load this" subtitle="Check your connection and try again." />
        <View style={{ paddingHorizontal: spacing.lg }}>
          <Button title="Try again" variant="outline" onPress={load} />
        </View>
      </View>
    );
  }
  if (!audience || !allCounts) return <View style={styles.page} />;
  if (audience.length === 0 && allCounts.news.all.people === 0) {
    return (
      <View style={styles.page}>
        <EmptyState icon="notifications-outline" title="Nobody to send to yet" subtitle="Approved businesses and customers show up here." />
      </View>
    );
  }

  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/Gibraltar', hour: '2-digit', hour12: false }));
  const late = hour >= 21 || hour < 8;

  return (
    <KeyboardAvoidingView style={styles.page} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 44}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {isDesktop ? (
          <View style={styles.columns}>
            <View style={styles.column}>{write}{sent}</View>
            <View style={styles.column}>{who}</View>
          </View>
        ) : (
          <>
            {write}
            <SectionLabel>Who gets it</SectionLabel>
            {who}
            {sent}
          </>
        )}
      </ScrollView>
      <View style={styles.footer}>
        <View style={styles.footerInner}>
          {!!missing && <Text style={[styles.hint, { textAlign: 'center', marginBottom: 6 }]}>{missing}</Text>}
          <Button title="Check and send" variant="accent" disabled={!ready} onPress={review} />
        </View>
      </View>

      <Modal visible={reviewing} transparent animationType={isDesktop ? 'fade' : 'slide'} onRequestClose={() => !sending && setReviewing(false)}>
        <View style={[styles.backdrop, isDesktop && { justifyContent: 'center', alignItems: 'center' }]}>
          <View style={[styles.sheet, isDesktop ? styles.sheetDesktop : { paddingBottom: insets.bottom + spacing.lg }]}>
            <ScrollView bounces={false}>
              <Text style={styles.sheetTitle}>Send {kind === 'offer' ? 'this offer ' : ''}to {goesTo}?</Text>
              <Text style={styles.sheetText}>It goes to their phones straight away and cannot be taken back.</Text>
              {phonesC > 0 && (
                <View style={styles.public}>
                  <Ionicons name="people" size={18} color={colors.info} />
                  <Text style={styles.publicText}>{phonesB > 0 ? 'This goes to customers as well as businesses.' : 'This goes to customers.'}</Text>
                </View>
              )}
              <Banner title={title} body={shownBody} />
              {late && <Text style={styles.warn}>It is late in Gibraltar. Their phones will buzz now.</Text>}
              {missedB.length > 0 && (
                <Text style={styles.sheetText}>
                  {missedB.length === 1 ? 'This business has no phone alerts and will not get it: ' : `These ${missedB.length} businesses have no phone alerts and will not get it: `}
                  {missedB.slice(0, 10).map((b) => b.name).join(', ')}
                  {missedB.length > 10 ? ` and ${missedB.length - 10} more` : ''}.
                </Text>
              )}
              {customersIn > phonesC && (
                <Text style={styles.sheetText}>{customers(customersIn - phonesC)} without phone alerts will not get it.</Text>
              )}
              {!!problem && <Text style={styles.warn}>{problem}</Text>}
            </ScrollView>
            <View style={{ height: spacing.md }} />
            <Button title="Send now" variant="accent" loading={sending} onPress={send} />
            <View style={{ height: spacing.sm }} />
            <Button title="Go back" variant="secondary" disabled={sending} onPress={() => setReviewing(false)} />
          </View>
        </View>
      </Modal>
    </KeyboardAvoidingView>
  );
}

/** Roughly how a phone shows it. */
function Banner({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.banner}>
      <View style={styles.bannerIcon}>
        <Text style={styles.bannerLetter}>R</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.bannerTitle, !title.trim() && { color: colors.textFaint }]}>{title.trim() || 'Title'}</Text>
        <Text style={[styles.bannerBody, !body.trim() && { color: colors.textFaint }]}>{body.trim() || 'Your message'}</Text>
      </View>
      <Text style={styles.bannerNow}>now</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.surfaceAlt },
  content: { padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.sm },
  columns: { flexDirection: 'row', gap: spacing.lg, alignItems: 'flex-start' },
  column: { flex: 1, minWidth: 0, gap: spacing.sm },
  label: { fontSize: 13, fontWeight: '700', color: colors.text, marginTop: spacing.sm, marginBottom: 6 },
  input: {
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
  },
  message: { minHeight: 96, textAlignVertical: 'top' },
  count: { fontSize: 12, color: colors.textMuted, textAlign: 'right', marginTop: 4 },
  rule: { flexDirection: 'row', gap: 6, marginTop: spacing.sm },
  ruleText: { flex: 1, fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  hint: { fontSize: 12.5, lineHeight: 18, color: colors.textMuted },
  link: { fontSize: 14, fontWeight: '700', color: colors.info },
  kinds: { flexDirection: 'row', gap: spacing.sm },
  kind: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.md, paddingVertical: 13, paddingHorizontal: 14 },
  kindOn: { borderColor: colors.info, backgroundColor: colors.infoBg },
  kindText: { fontSize: 15, fontWeight: '700', color: colors.text },
  public: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.infoBg, borderRadius: radius.md, padding: 12, marginBottom: spacing.sm },
  publicText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: colors.info },
  whoHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  whoCount: { fontSize: 17, fontWeight: '800', color: colors.text },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cat: { borderRadius: radius.pill, borderWidth: 1, borderColor: colors.borderStrong, paddingVertical: 8, paddingHorizontal: 13, backgroundColor: colors.surface },
  catOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  catSome: { backgroundColor: colors.infoBg, borderColor: colors.info },
  catText: { fontSize: 13, fontWeight: '600', color: colors.slate700 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  rowName: { fontSize: 15, fontWeight: '600', color: colors.text },
  noPhone: { fontSize: 11.5, fontWeight: '700', color: colors.pending, backgroundColor: colors.pendingBg, borderRadius: radius.pill, overflow: 'hidden', paddingHorizontal: 9, paddingVertical: 4 },
  sentRow: { paddingVertical: 10 },
  sentBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  sentBody: { fontSize: 13.5, lineHeight: 19, color: colors.slate700, marginVertical: 3 },
  footer: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border, paddingHorizontal: spacing.md, paddingVertical: 10 },
  footerInner: { width: '100%', maxWidth: 480, alignSelf: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(10,20,40,0.45)', justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', backgroundColor: colors.surfaceAlt, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: spacing.lg },
  sheetDesktop: { width: 480, borderRadius: radius.lg },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: colors.text },
  sheetText: { fontSize: 14, lineHeight: 20, color: colors.slate700, marginTop: 6, marginBottom: spacing.sm },
  warn: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: colors.danger, marginTop: spacing.sm },
  banner: { flexDirection: 'row', gap: 10, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 13, ...shadow.raised },
  bannerIcon: { width: 36, height: 36, borderRadius: 9, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  bannerLetter: { color: colors.textInverse, fontSize: 18, fontWeight: '800' },
  bannerTitle: { fontSize: 14.5, fontWeight: '700', color: colors.text },
  bannerBody: { fontSize: 14, lineHeight: 19, color: colors.text, marginTop: 1 },
  bannerNow: { fontSize: 12, color: colors.textMuted },
});
