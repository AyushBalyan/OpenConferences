'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { BILLING_COUNTRIES } from '@openconferences/schemas';
import {
  Badge,
  Button,
  FileDrop,
  Message,
  Modal,
  ProgressBar,
  SectionCard,
  SelectField,
  TextArea,
  TextField,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import {
  amountDue,
  countryName,
  detailsComplete,
  money,
  registrationStage,
  testCheckoutSignature,
  type Registration,
} from '@/lib/registration';
import { megabytes, type Paper } from '@/lib/submission';
import { formatDay } from '@/lib/submit-link';
import { putFile } from '@/lib/upload';
import { useMe } from '@/shell/session';
import flow from '@/flow/flow.module.css';
import f from '@/running/finance.module.css';
import { Glyph } from '@/components/glyph';

const PROOF_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const PROOF_MAX_BYTES = 10_485_760;
const PROVIDER_SCRIPT = 'https://checkout.razorpay.com/v1/checkout.js';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

interface Checkout {
  provider: string;
  orderId: string;
  keyId: string;
  amountMinor: number;
  currency: string;
}

interface ProviderResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

/** Opens the payment provider's own window. It stays as it is; the app only starts it. */
async function openProviderWindow(
  checkout: Checkout,
  labels: { name: string; description: string },
  done: (result: ProviderResult) => void,
  closed: (message: string) => void,
) {
  type ProviderWindow = new (options: Record<string, unknown>) => {
    open: () => void;
    on: (event: string, handler: () => void) => void;
  };
  const scope = window as unknown as { Razorpay?: ProviderWindow };
  if (!scope.Razorpay) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      const timer = window.setTimeout(() => reject(new Error('timeout')), 20_000);
      script.src = PROVIDER_SCRIPT;
      script.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      script.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('script'));
      };
      document.body.appendChild(script);
    });
  }
  if (!scope.Razorpay) throw new Error('script');
  const provider = new scope.Razorpay({
    key: checkout.keyId,
    amount: checkout.amountMinor,
    currency: checkout.currency,
    order_id: checkout.orderId,
    name: labels.name,
    description: labels.description,
    handler: done,
    modal: {
      ondismiss: () => closed('You closed the payment window. Nothing was paid.'),
    },
  });
  provider.on('payment.failed', () =>
    closed('The payment did not go through. Nothing was taken. You can try again.'),
  );
  provider.open();
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className={flow.fact}>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function SavedDetails({ registration }: { registration: Registration }) {
  return (
    <dl className={f.invoice + ' ' + flow.facts}>
      <Fact label="Billed to">{registration.billingName}</Fact>
      <Fact label="Address">{registration.billingAddress}</Fact>
      <Fact label="Affiliation">{registration.billingAffiliation}</Fact>
      {registration.billingCountry ? (
        <Fact label="Country">{countryName(registration.billingCountry)}</Fact>
      ) : null}
      {registration.billingTaxId ? <Fact label="Tax ID">{registration.billingTaxId}</Fact> : null}
      {registration.billingEmail ? (
        <Fact label="Invoice email">{registration.billingEmail}</Fact>
      ) : null}
      <Fact label="Rate">{registration.audience === 'STUDENT' ? 'Student' : 'Regular'}</Fact>
    </dl>
  );
}

function DetailsForm({
  paper,
  registration,
  studentRate,
  reload,
}: {
  paper: Paper;
  registration: Registration;
  studentRate: boolean;
  reload: () => Promise<void>;
}) {
  const me = useMe();
  // The invoice is usually for the person registering, so their name is offered.
  const [name, setName] = useState(registration.billingName ?? me.name);
  const [email, setEmail] = useState(registration.billingEmail ?? '');
  const [address, setAddress] = useState(registration.billingAddress ?? '');
  const [taxId, setTaxId] = useState(registration.billingTaxId ?? '');
  const [affiliation, setAffiliation] = useState(registration.billingAffiliation ?? '');
  const [country, setCountry] = useState(registration.billingCountry ?? '');
  const [audience, setAudience] = useState(registration.audience);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const ready = name.trim() && address.trim() && affiliation.trim() && country;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !ready) return;
    setProblem(null);
    setBusy(true);
    try {
      expectStatus(
        await api.billing.createRegistration({
          params: { conferenceId: paper.conferenceId, paperId: paper.id },
          body: {
            billingName: name.trim(),
            billingAddress: address.trim(),
            billingAffiliation: affiliation.trim(),
            billingCountry: country,
            audience,
            ...(email.trim() ? { billingEmail: email.trim() } : {}),
            ...(taxId.trim() ? { billingTaxId: taxId.trim() } : {}),
          },
        }),
        201,
        "We couldn't save your details. Check them and try again.",
      );
      await reload();
    } catch (error) {
      setProblem(problemText(error, "We couldn't save your details. Check them and try again."));
    }
    setBusy(false);
  };

  return (
    <form className={f.invoice + ' ' + flow.stack} onSubmit={save} noValidate>
      <span className={flow.strong}>Who the invoice is for</span>
      <div className={flow.fields}>
        <TextField
          label="Name on the invoice"
          autoComplete="name"
          required
          maxLength={150}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="Affiliation"
          autoComplete="organization"
          required
          maxLength={300}
          value={affiliation}
          onChange={(event) => setAffiliation(event.target.value)}
        />
      </div>
      <TextArea
        label="Billing address"
        autoComplete="street-address"
        required
        rows={3}
        maxLength={400}
        value={address}
        onChange={(event) => setAddress(event.target.value)}
      />
      <div className={flow.fields}>
        <SelectField
          label="Country"
          autoComplete="country"
          required
          value={country}
          onChange={(event) => setCountry(event.target.value)}
        >
          <option value="">Choose a country</option>
          {[...BILLING_COUNTRIES]
            .map((code) => ({ code, name: countryName(code) }))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
        </SelectField>
        {studentRate ? (
          <SelectField
            label="Rate"
            hint="The student rate needs proof that you are a student."
            value={audience}
            onChange={(event) => setAudience(event.target.value as Registration['audience'])}
          >
            <option value="REGULAR">Regular</option>
            <option value="STUDENT">Student</option>
          </SelectField>
        ) : null}
      </div>
      <div className={flow.fields}>
        <TextField
          label="Tax ID (optional)"
          maxLength={50}
          value={taxId}
          onChange={(event) => setTaxId(event.target.value)}
        />
        <TextField
          label="Email for the invoice (optional)"
          type="email"
          autoComplete="email"
          maxLength={254}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      {problem ? <Message tone="danger">{problem}</Message> : null}
      <div className={flow.row}>
        <Button kind="main" type="submit" busy={busy} disabled={!ready}>
          Save and continue
        </Button>
        {!ready ? (
          <span className={flow.small}>Fill in the name, affiliation, address and country.</span>
        ) : null}
      </div>
    </form>
  );
}

function StudentProof({
  paper,
  registration,
  reload,
}: {
  paper: Paper;
  registration: Registration;
  reload: () => Promise<void>;
}) {
  const params = { conferenceId: paper.conferenceId, paperId: paper.id };
  const proof = registration.latestVerification ?? null;
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const mayUpload =
    registration.status === 'PENDING' || registration.status === 'AWAITING_VERIFICATION';
  const needsNew =
    !proof ||
    proof.status === 'REJECTED' ||
    proof.status === 'CLARIFICATION_REQUESTED' ||
    proof.scanStatus === 'INFECTED';

  const choose = (chosen: File) => {
    const type =
      chosen.type ||
      (/\.pdf$/i.test(chosen.name)
        ? 'application/pdf'
        : /\.png$/i.test(chosen.name)
          ? 'image/png'
          : /\.jpe?g$/i.test(chosen.name)
            ? 'image/jpeg'
            : '');
    if (!PROOF_TYPES.includes(type)) {
      setFile(null);
      setProblem('Choose a PDF, a JPEG or a PNG.');
      return;
    }
    if (chosen.size === 0 || chosen.size > PROOF_MAX_BYTES) {
      setFile(null);
      setProblem('That file is larger than 10 MB, or empty. Choose another.');
      return;
    }
    setProblem(null);
    setFile(chosen);
  };

  const upload = async () => {
    if (!file || progress !== null) return;
    setProblem(null);
    setProgress(0);
    try {
      const type = file.type || 'application/pdf';
      const started = expectStatus(
        await api.billing.initiateStudentDocUpload({
          params,
          body: {
            originalFilename: file.name.slice(0, 255),
            contentType: type,
            sizeBytes: file.size,
          },
        }),
        200,
        "We couldn't start the upload.",
      );
      await putFile(started.uploadUrl, file, type, setProgress);
      expectStatus(
        await api.billing.completeStudentDocUpload({
          params,
          body: { objectKey: started.objectKey },
        }),
        201,
        "We couldn't finish the upload.",
      );
      setFile(null);
      setRound((value) => value + 1);
      await reload();
    } catch (error) {
      setProblem(problemText(error, "The upload didn't finish. Try again."));
    }
    setProgress(null);
  };

  const state = !proof
    ? null
    : proof.scanStatus === 'INFECTED'
      ? {
          tone: 'danger' as const,
          text: 'Your document did not pass the virus check. Upload a different one.',
        }
      : proof.scanStatus === 'PENDING_SCAN'
        ? { tone: 'attention' as const, text: 'Your document is being checked…' }
        : proof.status === 'APPROVED'
          ? { tone: 'good' as const, text: 'Your student status is confirmed.' }
          : proof.status === 'REJECTED'
            ? { tone: 'danger' as const, text: 'Your document was not accepted.' }
            : proof.status === 'CLARIFICATION_REQUESTED'
              ? { tone: 'attention' as const, text: 'The organisers ask for more information.' }
              : {
                  tone: 'good' as const,
                  text: 'Your document is received. The organisers will check it.',
                };

  return (
    <div className={flow.stack}>
      <span className={flow.strong}>Proof that you are a student</span>
      {state ? (
        <Message tone={state.tone}>
          {state.text}
          {proof?.note ? ` They wrote: “${proof.note}”` : ''}
        </Message>
      ) : (
        <p className={flow.text}>
          Upload a student card or a letter from your institution. The organisers check it.
        </p>
      )}
      {mayUpload && needsNew ? (
        <>
          <FileDrop
            key={round}
            label="Drop your document here, or choose it"
            hint="PDF, JPEG or PNG, up to 10 MB."
            accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
            onFile={choose}
          />
          {file ? <span className={flow.small}>{megabytes(file.size)}</span> : null}
          {progress !== null ? <ProgressBar label="Uploading" value={progress} /> : null}
          {problem ? <Message tone="danger">{problem}</Message> : null}
          <div>
            <Button
              kind="second"
              busy={progress !== null}
              disabled={!file}
              onClick={() => void upload()}
            >
              Upload the document
            </Button>
          </div>
        </>
      ) : null}
    </div>
  );
}

function Pay({
  paper,
  registration,
  conferenceName,
  reload,
}: {
  paper: Paper;
  registration: Registration;
  conferenceName: string;
  reload: () => Promise<void>;
}) {
  const params = { conferenceId: paper.conferenceId, paperId: paper.id };
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const [test, setTest] = useState<Checkout | null>(null);
  const due = amountDue(registration);
  const more = registration.status === 'ADDITIONAL_PAYMENT_REQUIRED';

  const confirm = async (result: ProviderResult) => {
    try {
      const verified = expectStatus(
        await api.billing.verifyPayment({ params, body: result }),
        200,
        "We couldn't confirm the payment. If money was taken, it will show here shortly.",
      );
      await reload();
      setNote(
        verified.captured
          ? { tone: 'good', text: 'Payment received. Thank you.' }
          : {
              tone: 'attention',
              text: 'The payment is being confirmed. Reload this page in a minute.',
            },
      );
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(
          error,
          "We couldn't confirm the payment. If money was taken, it will show here shortly.",
        ),
      });
    }
    setBusy(false);
  };

  const start = async () => {
    if (busy) return;
    setNote(null);
    setBusy(true);
    try {
      const checkout = expectStatus(
        await api.billing.initiatePayment({
          params,
          headers: { 'idempotency-key': crypto.randomUUID() },
          body: {},
        }),
        200,
        "We couldn't start the payment. Try again.",
      );
      // Locally and in tests there is no provider: the app shows a test payment that moves no money.
      if (checkout.provider === 'mock') {
        setTest(checkout);
        return;
      }
      await openProviderWindow(
        checkout,
        {
          name: conferenceName,
          description: `Registration: ${paper.title}`.slice(0, 250),
        },
        (result) => void confirm(result),
        (message) => {
          setNote({ tone: 'attention', text: message });
          setBusy(false);
        },
      );
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(error, "We couldn't open the payment window. Try again."),
      });
      setBusy(false);
    }
  };

  const payTest = async () => {
    if (!test) return;
    const paymentId = `pay_test${crypto.randomUUID().replace(/-/g, '')}`;
    const signature = await testCheckoutSignature(test.orderId, paymentId);
    setTest(null);
    await confirm({
      razorpay_payment_id: paymentId,
      razorpay_order_id: test.orderId,
      razorpay_signature: signature,
    });
  };

  return (
    <div className={flow.stack}>
      {registration.paymentQuoteError ? (
        <Message tone="danger">{registration.paymentQuoteError}</Message>
      ) : null}
      {due ? (
        <div className={f.balance}>
          <span className={flow.small}>{more ? 'Still to pay' : 'To pay'}</span>
          <strong>{money(due.amountMinor, due.currency)}</strong>
          <div className={flow.row}>
            {registration.paymentQuote?.timing === 'EARLY' && !more ? (
              <Badge tone="good">Early rate</Badge>
            ) : null}
            {registration.isAdditionalPaper ? <Badge>Additional paper</Badge> : null}
          </div>
        </div>
      ) : null}
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <div className={flow.row}>
        <Button
          kind="main"
          busy={busy}
          disabled={!due || Boolean(registration.paymentQuoteError)}
          onClick={() => void start()}
        >
          <Glyph name="Registration" /> {more ? 'Pay the difference' : 'Pay now'}
        </Button>
        <span className={flow.small}>The payment opens in the payment provider&apos;s window.</span>
      </div>
      <Modal
        open={test !== null}
        kicker="Test payment"
        title="No money moves"
        onClose={() => {
          setTest(null);
          setBusy(false);
          setNote({ tone: 'attention', text: 'You closed the payment window. Nothing was paid.' });
        }}
        actions={
          <>
            <Button
              kind="second"
              onClick={() => {
                setTest(null);
                setBusy(false);
              }}
            >
              Cancel
            </Button>
            <Button kind="main" onClick={() => void payTest()}>
              Complete the test payment
            </Button>
          </>
        }
      >
        <p className={flow.text}>
          No payment provider is set up here, so this stands in for its window. Completing it marks{' '}
          {test ? money(test.amountMinor, test.currency) : ''} as paid for this paper, in this test
          database only.
        </p>
      </Modal>
    </div>
  );
}

function Invoice({ paper, registration }: { paper: Paper; registration: Registration }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  if (!registration.invoice)
    return <p className={flow.small}>Your invoice is being prepared. Reload this page shortly.</p>;
  const open = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const invoice = expectStatus(
        await api.billing.getInvoice({
          params: { conferenceId: paper.conferenceId, paperId: paper.id },
        }),
        200,
        "We couldn't open the invoice. Try again shortly.",
      );
      if (invoice.downloadUrl) window.open(invoice.downloadUrl, '_blank', 'noopener');
    } catch (error) {
      setProblem(problemText(error, "We couldn't open the invoice. Try again shortly."));
    }
    setBusy(false);
  };
  return (
    <>
      <div>
        <Button kind="second" busy={busy} onClick={() => void open()}>
          Open invoice {registration.invoice.number}
        </Button>
      </div>
      {problem ? <Message tone="danger">{problem}</Message> : null}
    </>
  );
}

/**
 * Registration and payment for an accepted paper. It exists only when the
 * registration module is on; chairs do not see it (decision D22).
 */
export function RegistrationSection({
  paper,
  registration,
  studentRate,
  conferenceName,
  timeZone,
  reload,
}: {
  paper: Paper;
  /** Null when the conference has not opened registration for this paper yet. */
  registration: Registration | null;
  studentRate: boolean;
  conferenceName: string;
  timeZone: string | null;
  reload: () => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);

  // A student document is checked for viruses after upload; look again until that is done.
  const checking = registration?.latestVerification?.scanStatus === 'PENDING_SCAN';
  useEffect(() => {
    if (!checking) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void reload();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [checking, reload]);

  if (!registration) {
    return (
      <SectionCard id="registration" title="Registration">
        <p className={flow.text}>
          Registration is not open for this paper yet. The organisers have still to set the fees and
          the date. You do not need to do anything now.
        </p>
      </SectionCard>
    );
  }

  const stage = registrationStage(registration, new Date());
  const closes = formatDay(registration.additionalGraceUntil ?? registration.deadlineAt, timeZone);
  // Details can be changed until the first payment is started.
  const editable = registration.status === 'PENDING' && !registration.lockedTiming;
  const showForm = stage === 'details' || (editable && editing);

  const steps = [
    'Billing',
    ...(registration.audience === 'STUDENT' ? ['Student proof'] : []),
    'Payment',
    'Registered',
  ];
  const step = showForm
    ? 0
    : stage === 'proof'
      ? 1
      : stage === 'pay'
        ? steps.length - 2
        : steps.length - 1;
  return (
    <div className={f.checkout}>
      <SectionCard id="registration" title="Registration">
        {stage !== 'closed' && stage !== 'over' ? (
          <ol className={f.steps} aria-label="Registration progress">
            {steps.map((label, i) => (
              <li
                key={label}
                aria-current={step === i ? 'step' : undefined}
                data-done={i < step || stage === 'paid'}
              >
                <span>
                  {i < step || stage === 'paid' ? <Glyph name="Decisions" size={16} /> : i + 1}
                </span>
                {stage === 'paid-awaiting-proof' && i === step ? 'Awaiting approval' : label}
              </li>
            ))}
          </ol>
        ) : null}
        {stage === 'paid' ? (
          <>
            <Message tone="good">
              This paper is registered
              {registration.registeredAt
                ? `, paid on ${formatDay(registration.registeredAt, timeZone)}`
                : ''}
              .
            </Message>
            <SavedDetails registration={registration} />
            <Invoice paper={paper} registration={registration} />
          </>
        ) : stage === 'paid-awaiting-proof' ? (
          <>
            <Message tone="attention">
              Your payment is received. The registration is complete once the organisers confirm
              your student status.
            </Message>
            <StudentProof paper={paper} registration={registration} reload={reload} />
            <Invoice paper={paper} registration={registration} />
          </>
        ) : stage === 'over' ? (
          <Message tone="attention">
            {registration.status === 'REFUNDED'
              ? 'This registration was refunded.'
              : registration.status === 'DISCARDED_NONPAYMENT'
                ? 'This registration was not paid in time and is closed.'
                : 'This registration was cancelled.'}{' '}
            Write to the organisers if this is a mistake.
          </Message>
        ) : stage === 'closed' ? (
          <Message tone="danger">
            The date to register, {closes}, has passed. Write to the organisers if you still want to
            register this paper.
          </Message>
        ) : (
          <>
            <p className={flow.text}>
              Register this paper by {closes} to keep it in the programme. One registration covers
              the paper.
            </p>
            {showForm ? (
              <DetailsForm
                key={registration.version}
                paper={paper}
                registration={registration}
                studentRate={studentRate}
                reload={async () => {
                  await reload();
                  setEditing(false);
                }}
              />
            ) : (
              <>
                <SavedDetails registration={registration} />
                {editable ? (
                  <div>
                    <Button kind="quiet" onClick={() => setEditing(true)}>
                      Change these details
                    </Button>
                  </div>
                ) : detailsComplete(registration) ? (
                  <p className={flow.small}>
                    These details are fixed now that a payment has been started.
                  </p>
                ) : null}
                {registration.audience === 'STUDENT' ? (
                  <StudentProof paper={paper} registration={registration} reload={reload} />
                ) : null}
                {stage === 'pay' ? (
                  <Pay
                    paper={paper}
                    registration={registration}
                    conferenceName={conferenceName}
                    reload={reload}
                  />
                ) : (
                  <p className={flow.small}>You can pay once your student document is in.</p>
                )}
              </>
            )}
          </>
        )}
      </SectionCard>
    </div>
  );
}
