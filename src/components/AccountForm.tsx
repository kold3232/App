import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, Text, TextInput, TextInputProps, View } from 'react-native';
import { useApp } from '../context/AppContext';
import { LEGAL_LAST_UPDATED, PRIVACY_SECTIONS, TERMS_SECTIONS } from '../data/legalContent';
import { OFFERS_WORDING } from '../lib/offers';
import { colors, spacing } from '../theme';
import { notify } from '../utils/alert';
import { MIN_PASSWORD_LENGTH, PASSWORD_RULE, isTooShort } from '../utils/password';
import { ForgotPasswordLink } from './ForgotPasswordLink';
import { LegalTextModal } from './LegalTextModal';
import { Button, Card, SectionLabel } from './ui';

/** The three sides of RockServ somebody can have an account on. */
export type AccountSide = 'customer' | 'company' | 'employee';

// On the website a business registers its interest and RockServ calls it back.
// Accounts are still created in the phone app, and existing ones can log in here.
const BUSINESS_CAN_SIGN_UP = Platform.OS !== 'web';
const REGISTER_INTEREST_URL = 'https://rockserv.gi/join#business';

type FieldName = 'code' | 'name' | 'email' | 'password' | 'phone' | 'address';
type Step = 'login' | 'create' | 'access';

// What each side needs to know about somebody, besides an email and password.
const DETAILS: Record<AccountSide, FieldName[]> = {
  customer: ['name', 'phone', 'address'],
  company: ['name', 'phone'],
  employee: ['code'],
};

const CREATE_LINK: Record<AccountSide, string> = {
  customer: 'New here? Create an account',
  company: BUSINESS_CAN_SIGN_UP ? 'New here? Create a business account' : 'New here? Register your business',
  employee: 'New here? Join with your team code',
};

const CREATE_BUTTON: Record<AccountSide, string> = {
  customer: 'Create account',
  company: 'Create business account',
  employee: 'Join team',
};

const FIELDS: Record<FieldName, TextInputProps & { label: string }> = {
  code: { label: 'Team code', placeholder: 'ABC123', autoCapitalize: 'characters', autoCorrect: false, maxLength: 6 },
  name: { label: 'Your name', placeholder: 'e.g. John Smith' },
  email: { label: 'Email', placeholder: 'you@example.com', autoCapitalize: 'none', autoCorrect: false, keyboardType: 'email-address' },
  password: { label: 'Password', placeholder: 'Your password', autoCapitalize: 'none', secureTextEntry: true },
  phone: { label: 'Phone number', placeholder: '+350 5400 0000', keyboardType: 'phone-pad' },
  address: { label: 'Address', placeholder: 'Street, block, floor, flat number...' },
};

/**
 * Logging in, creating an account and adding a side to an account that is
 * already signed in: one form, which only asks for what it does not know yet.
 *
 * `inSheet` is for a guest who is in the middle of sending something. Whatever
 * the account turns out to be, they stay where they are.
 */
export function AccountForm({ side, inSheet }: { side: AccountSide; inSheet?: boolean }) {
  const {
    authEmail,
    signIn,
    signUpCustomer,
    signUpBusiness,
    signUpEmployee,
    redeemEmployeeInvite,
    customerAccessGranted,
    submitCustomerAccessCode,
    hasAcceptedLegal,
    acceptLegal,
  } = useApp();
  const signedIn = !!authEmail;
  const [chosenStep, setStep] = useState<Step>(inSheet ? 'create' : 'login');
  const [values, setValues] = useState<Record<FieldName, string>>({ code: '', name: '', email: '', password: '', phone: '', address: '' });
  const [accessCode, setAccessCode] = useState('');
  const [offers, setOffers] = useState(false);
  const [loading, setLoading] = useState(false);
  const [legal, setLegal] = useState<'terms' | 'privacy' | null>(null);

  // No new customers until RockServ opens, except with a code.
  const customersClosed = side === 'customer' && !customerAccessGranted;
  const step: Step = signedIn ? (customersClosed ? 'access' : 'create') : customersClosed && chosenStep === 'create' ? 'access' : chosenStep;

  async function run(work: () => Promise<void>) {
    setLoading(true);
    try {
      await work();
    } finally {
      setLoading(false);
    }
  }

  if (step === 'access') {
    return (
      <>
        <Text style={styles.heading}>Not open yet</Text>
        <Text style={styles.text}>RockServ opens to customers soon. If you have been given an access code, enter it here.</Text>
        <Card>
          <SectionLabel>Access code</SectionLabel>
          <TextInput
            style={styles.input}
            value={accessCode}
            onChangeText={setAccessCode}
            placeholder="Your code"
            placeholderTextColor={colors.textFaint}
            selectionColor={colors.primary}
            autoCapitalize="characters"
            autoCorrect={false}
          />
        </Card>
        <View style={styles.button}>
          <Button
            title="Continue"
            variant="accent"
            loading={loading}
            disabled={!accessCode.trim()}
            onPress={() =>
              run(async () => {
                const { error } = await submitCustomerAccessCode(accessCode);
                if (error) notify('Could not use that code', error);
              })
            }
          />
        </View>
        {!signedIn && <TextLink label="Back to log in" onPress={() => setStep('login')} />}
      </>
    );
  }

  if (signedIn && side === 'company' && !BUSINESS_CAN_SIGN_UP) {
    return (
      <>
        <Text style={styles.heading}>Bring your business to RockServ</Text>
        <Text style={styles.text}>
          Leave your details and we'll call you to get you set up. Already spoken to us? Finish setting up in the RockServ iPhone app.
        </Text>
        <Button title="Register your business" variant="accent" onPress={() => Linking.openURL(REGISTER_INTEREST_URL)} />
      </>
    );
  }

  const creating = step === 'create';
  const login: FieldName[] = ['email', 'password'];
  const fields: FieldName[] = signedIn
    ? DETAILS[side]
    : creating
      ? side === 'employee'
        ? ['code', ...login]
        : ['name', ...login, ...DETAILS[side].filter((f) => f !== 'name')]
      : login;

  // Somebody signed in already has the switch on the Account page.
  const askAboutOffers = creating && !signedIn && side !== 'employee';

  const ready = fields.every((f) =>
    f === 'password' && creating ? values.password.length >= MIN_PASSWORD_LENGTH : f === 'code' ? values.code.trim().length === 6 : values[f].trim().length > 0
  );

  async function submit() {
    const email = values.email.trim();
    const { password } = values;
    const name = values.name.trim();
    const phone = values.phone.trim();

    // The line under the button says so. Done first, so that it is on the
    // phone by the time the account exists and can be put on its record.
    if (!signedIn && (creating || !hasAcceptedLegal)) acceptLegal();

    if (!creating) {
      const { error } = await signIn(email, password, side, inSheet);
      if (error) notify('Could not log in', error);
      return;
    }

    const { error, needsEmailConfirmation } =
      side === 'customer'
        ? await signUpCustomer(authEmail ?? email, password, { name, phone, address: values.address.trim() }, offers)
        : side === 'company'
          ? await signUpBusiness(authEmail ?? email, password, { name, phone }, offers)
          : signedIn
            ? {}
            : await signUpEmployee(email, password);
    if (error) {
      notify('Could not create your account', error);
      return;
    }
    if (needsEmailConfirmation) {
      notify(
        'Check your email',
        `We sent a link to ${email}. Open it, then log in here${side === 'employee' ? ' and enter your team code' : ''}.`
      );
      setStep('login');
      return;
    }
    if (side === 'employee') {
      const joined = await redeemEmployeeInvite(values.code.trim());
      if (joined.error) notify('Could not join the team', joined.error);
    }
  }

  return (
    <>
      {signedIn && (
        <Text style={styles.text}>
          {side === 'customer'
            ? 'Add your details so businesses can get back to you.'
            : side === 'company'
              ? 'Add your details to list your business with this same login.'
              : 'Enter the code your manager gave you.'}
        </Text>
      )}
      <Card>
        {fields.map((f, i) => {
          const { label, ...input } = FIELDS[f];
          return (
            <View key={f} style={[styles.field, i > 0 && styles.fieldBorder]}>
              <SectionLabel>{label}</SectionLabel>
              <TextInput
                {...input}
                accessibilityLabel={label}
                style={styles.input}
                value={values[f]}
                onChangeText={(next) => setValues((prev) => ({ ...prev, [f]: f === 'code' ? next.toUpperCase() : next }))}
                placeholder={f === 'password' && creating ? PASSWORD_RULE : input.placeholder}
                placeholderTextColor={colors.textFaint}
                selectionColor={colors.primary}
              />
              {f === 'password' && creating && isTooShort(values.password) && (
                <Text style={styles.tooShort}>{PASSWORD_RULE}, please.</Text>
              )}
            </View>
          );
        })}
      </Card>

      {askAboutOffers && (
        <Pressable style={styles.offers} onPress={() => setOffers(!offers)} accessibilityRole="checkbox" aria-checked={offers} accessibilityLabel={OFFERS_WORDING}>
          <Ionicons name={offers ? 'checkbox' : 'square-outline'} size={22} color={offers ? colors.info : colors.textFaint} />
          <Text style={styles.offersText}>{OFFERS_WORDING}</Text>
        </Pressable>
      )}

      <View style={styles.button}>
        <Button
          title={!creating ? 'Log in' : signedIn && side !== 'employee' ? 'Save' : CREATE_BUTTON[side]}
          variant="accent"
          onPress={() => run(submit)}
          disabled={!ready}
          loading={loading}
        />
      </View>

      {!signedIn && (
        <>
          <Text style={styles.legal}>
            By continuing you agree to our{' '}
            <Text style={styles.legalLink} onPress={() => setLegal('terms')}>
              Terms
            </Text>{' '}
            and{' '}
            <Text style={styles.legalLink} onPress={() => setLegal('privacy')}>
              Privacy Policy
            </Text>
            .
          </Text>
          {!creating && <ForgotPasswordLink email={values.email} />}
          {creating ? (
            <TextLink label="Already have an account? Log in" onPress={() => setStep('login')} />
          ) : side === 'company' && !BUSINESS_CAN_SIGN_UP ? (
            <TextLink label={CREATE_LINK.company} onPress={() => Linking.openURL(REGISTER_INTEREST_URL)} />
          ) : (
            <TextLink label={customersClosed ? 'Have an access code?' : CREATE_LINK[side]} onPress={() => setStep('create')} />
          )}
        </>
      )}

      <LegalTextModal
        visible={legal !== null}
        onClose={() => setLegal(null)}
        title={legal === 'privacy' ? 'Privacy Policy' : 'Terms of Service'}
        lastUpdated={LEGAL_LAST_UPDATED}
        sections={legal === 'privacy' ? PRIVACY_SECTIONS : TERMS_SECTIONS}
      />
    </>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={10} accessibilityRole="button">
      <Text style={styles.link}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  heading: { fontSize: 17, fontWeight: '800', color: colors.text, textAlign: 'center' },
  text: { fontSize: 13.5, color: colors.textMuted, lineHeight: 20, textAlign: 'center', marginTop: 4, marginBottom: spacing.md },
  field: { paddingVertical: spacing.sm },
  fieldBorder: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: 2 },
  input: { fontSize: 16, color: colors.text, marginTop: 6, padding: 0 },
  tooShort: { fontSize: 12.5, color: colors.danger, marginTop: 6 },
  offers: { flexDirection: 'row', gap: 10, marginTop: spacing.md, paddingHorizontal: 4 },
  offersText: { flex: 1, fontSize: 13.5, lineHeight: 20, color: colors.slate700 },
  button: { marginTop: spacing.lg },
  legal: { fontSize: 12, color: colors.textMuted, textAlign: 'center', marginTop: spacing.md, lineHeight: 18 },
  legalLink: { textDecorationLine: 'underline' },
  link: { fontSize: 13.5, fontWeight: '700', color: colors.info, textAlign: 'center', marginTop: spacing.lg },
});
