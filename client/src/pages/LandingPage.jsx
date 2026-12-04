import { useState, useEffect, useRef, useId, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';
import toast from 'react-hot-toast';
import {
  CheckCircle2,
  ArrowRight,
  ArrowUpRight,
  ShieldCheck,
  Users,
  Lock,
  Clock,
  Check,
  PhoneCall,
  Cpu,
  Laptop,
  Briefcase,
  Menu,
  X,
  Pause,
  Play,
  Landmark,
  FileCheck2,
  SlidersHorizontal,
} from 'lucide-react';
import BrandLogo from '../components/BrandLogo';

const CAPABILITY_MODULES = [
  {
    code: '01 · STATUTORY COMPLIANCE',
    title: 'EPF, ESIC, PT & Labour Codes',
    metric: '50% Basic Wage Rule',
    desc: 'Follows 2026 Indian Labour Code salary rules automatically. Handles EPF wage caps, ESIC (up to ₹21,000 gross/mo), state Professional Tax, LWF, and monthly EPFO ECR files.',
    tag: 'EPFO · ESIC · LWF · PT',
  },
  {
    code: '02 · 2026 INCOME TAX & TDS',
    title: 'New Tax Regime & Proofs',
    metric: 'Zero Tax up to ₹12.75L',
    desc: 'Includes ₹75,000 Standard Deduction and Section 87A rebate under the 2026 New Tax Regime, plus Form 12BB tax-saving proof submission and Form 24Q / Form 16 readiness.',
    tag: 'Sec 115BAC · Form 12BB · Form 16',
  },
  {
    code: '03 · OWN-BANK SALARY FILE',
    title: 'Direct Corporate Bank Payout',
    metric: 'No Platform Wallet Needed',
    desc: 'Your money never sits in a third-party wallet. Download ready-to-upload salary payment files for HDFC E-Net, ICICI CIB, Axis, SBI, or NEFT and update UTR numbers after transfer.',
    tag: 'HDFC · ICICI · AXIS · SBI',
  },
  {
    code: '04 · EMPLOYEE SELF-SERVICE',
    title: 'Dedicated Staff Portal (/ess)',
    metric: 'Private Staff Login',
    desc: 'Give every employee a secure login to download monthly payslips and Form 16, apply for leaves, upload expense bills, submit tax declarations, and track salary advances.',
    tag: 'Payslips · Leaves · Claims',
  },
  {
    code: '05 · CONSULTANTS & LOANS',
    title: 'Freelancer TDS & Staff EMIs',
    metric: 'Sec 194C / 194J Ready',
    desc: 'Pay independent consultants and vendors with automatic 2% or 10% TDS deduction, and recover employee salary loans or advances automatically through monthly EMIs.',
    tag: 'Consultants · Advances · EMIs',
  },
  {
    code: '06 · HR LETTERS & EXITS',
    title: 'Offer Letters, Assets & F&F',
    metric: 'Gratuity & Leave Encash',
    desc: 'Generate Offer, Confirmation, Increment, and Relieving letters with your company logo and signature, track assigned laptops, and settle Full & Final (F&F) exits accurately.',
    tag: 'Letterheads · Assets · F&F',
  },
];

const TICKER_ITEMS = [
  '50% BASIC WAGE RULE (2026 LABOUR CODE)',
  'ZERO INCOME TAX UP TO ₹12.75L (NEW REGIME)',
  'MONTHLY EPFO ECR FILE EXPORT',
  'ESIC AUTO-APPLIED (≤ ₹21,000/MO)',
  'OWN-BANK SALARY FILES (HDFC / ICICI / AXIS / SBI)',
  'FORM 12BB TAX DECLARATIONS',
  'CONSULTANT TDS (SEC 194C / 194J)',
  'FULL & FINAL SETTLEMENT + GRATUITY',
  'EMPLOYEE PORTAL & PRINTABLE PAYSLIPS',
];

const PINNED_PHASES = [
  {
    step: '01',
    short: 'Staff Onboarding & HR Letters',
    title: 'Add employees cleanly and verify PAN, UAN & Bank IFSC first.',
    desc: 'Upload your Excel employee list in one click, catch missing PAN or wrong IFSC codes before payday, assign company laptops, and issue Offer or Appointment letters with your logo.',
  },
  {
    step: '02',
    short: 'PF, ESIC, PT & 2026 Income Tax',
    title: 'Every statutory deduction calculated automatically by Indian 2026 rules.',
    desc: 'Validates the 50% Basic + DA wage structure, calculates EPF (12% + ECR), ESIC (0.75% / 3.25%), State Professional Tax (incl. Maharashtra Feb ₹300), LWF, and TDS under New or Old Regime.',
  },
  {
    step: '03',
    short: 'Attendance, Expenses, Loans & F&F',
    title: 'Loss of Pay (LOP), travel claims, loan EMIs & exits in one run.',
    desc: 'Sync approved leave / LOP days and overtime hours, add tax-free travel & medical reimbursements, deduct monthly salary loan EMIs, pay 194C/194J consultants, and close Full & Final exits.',
  },
  {
    step: '04',
    short: 'Own-Bank Salary File & UTR Tracking',
    title: 'Transfer directly from your company bank — zero wallet lock-in.',
    desc: 'Download formatted payment batches for HDFC E-Net, ICICI CIB, Axis, SBI, or NEFT, mark paid entries with bank UTR numbers, download EPFO ECR text files, and send encrypted payslips.',
  },
];

let cachedDisplayTransitionSupport;
function canTransitionDisplay() {
  if (cachedDisplayTransitionSupport !== undefined) return cachedDisplayTransitionSupport;
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  const beforeDisplay = getComputedStyle(probe).display;
  probe.style.display = 'none';
  cachedDisplayTransitionSupport = beforeDisplay === 'block' && getComputedStyle(probe).display === 'block';
  probe.remove();
  return cachedDisplayTransitionSupport;
}

function supportsTopLayerExit() {
  return typeof window !== 'undefined' && Boolean(window.CSS?.supports?.('overlay', 'auto')) && canTransitionDisplay();
}

export default function LandingPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const dialogTitleId = useId();

  // Scroll & Animation Telemetry
  const [scrollY, setScrollY] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [stageProgress, setStageProgress] = useState(0);
  const [railProgress, setRailProgress] = useState(0);
  const [manualPhase, setManualPhase] = useState(null);
  const [statsAnimated, setStatsAnimated] = useState(false);

  // Interactive Controls
  const [heroTab, setHeroTab] = useState('batch'); // 'batch' | 'tax' | 'bank'
  const [modelTab, setModelTab] = useState('managed'); // 'saas' | 'managed'
  const [tickerPaused, setTickerPaused] = useState(false);
  const [activeVaultIdx, setActiveVaultIdx] = useState(0);

  // Signature Move: Interactive Salary & Statutory Calculator
  const [headcount, setHeadcount] = useState(120);
  const [avgAnnualCtcLakhs, setAvgAnnualCtcLakhs] = useState(12);
  const [simRegime, setSimRegime] = useState('NEW');

  // Navigation & Native Dialog State
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const stageRef = useRef(null);
  const railOuterRef = useRef(null);
  const railTrackRef = useRef(null);
  const statsRef = useRef(null);
  const dialogRef = useRef(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    company_name: '',
    team_size: '51-200',
    service_interest: 'MANAGED_OUTSOURCING',
    notes: '',
  });

  // ── Spotlight Pointer Handler ────────────────────────────────────────────
  const handleSpotlightMove = useCallback((e) => {
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - rect.left}px`);
    el.style.setProperty('--my', `${e.clientY - rect.top}px`);
  }, []);

  // ── Scroll Tracking: Page Progress, Pinned Engine & Horizontal Rail ──────
  useEffect(() => {
    let ticking = false;
    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    function handleScroll() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const currentY = window.pageYOffset || document.documentElement.scrollTop || 0;
        setScrollY(currentY);

        const docHeight = document.documentElement.scrollHeight - window.innerHeight;
        const total = docHeight > 0 ? (currentY / docHeight) * 100 : 0;
        setScrollProgress(Math.min(100, Math.max(0, total)));

        if (stageRef.current) {
          const rect = stageRef.current.getBoundingClientRect();
          const travel = rect.height - window.innerHeight;
          if (travel > 40) {
            const pct = Math.max(0, Math.min(1, -rect.top / travel));
            setStageProgress(pct);
          }
        }

        if (!reducedMotion && railOuterRef.current && railTrackRef.current && window.innerWidth > 1024) {
          const rect = railOuterRef.current.getBoundingClientRect();
          const travel = rect.height - window.innerHeight;
          if (travel > 40) {
            const pct = Math.max(0, Math.min(1, -rect.top / travel));
            setRailProgress(pct);
            const maxShift = Math.max(0, railTrackRef.current.scrollWidth - window.innerWidth + 48);
            railTrackRef.current.style.transform = `translate3d(${-pct * maxShift}px, 0, 0)`;
          }
        } else if (railTrackRef.current && window.innerWidth <= 1024) {
          railTrackRef.current.style.transform = '';
        }

        ticking = false;
      });
    }

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });
    handleScroll();
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  // ── IntersectionObserver Reveal (Fail-Safe Visibility) ───────────────────
  useEffect(() => {
    const els = document.querySelectorAll('.scroll-animate');
    if (typeof IntersectionObserver === 'undefined') {
      els.forEach((el) => el.classList.add('is-visible'));
      setStatsAnimated(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            if (entry.target.id === 'stats-section') {
              setStatsAnimated(true);
            }
          }
        });
      },
      { threshold: 0, rootMargin: '80px 0px 80px 0px' }
    );

    els.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  const [accuracyCount, setAccuracyCount] = useState(0);
  const [timeCount, setTimeCount] = useState(15);
  useEffect(() => {
    if (!statsAnimated) return;
    const duration = 1100;
    const startTime = performance.now();
    function step(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const ease = 1 - Math.pow(1 - progress, 3);
      setAccuracyCount(Number((ease * 99.9).toFixed(1)));
      setTimeCount(Math.max(2, Math.round(15 - ease * 13)));
      if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }, [statsAnimated]);

  // ── Native <dialog> Modal Control ────────────────────────────────────────
  const closeModalGracefully = useCallback(() => {
    const dlg = dialogRef.current;
    if (!dlg || !dlg.open) {
      setShowModal(false);
      return;
    }
    if (!supportsTopLayerExit()) {
      dlg.setAttribute('data-closing', '');
      const animations = typeof dlg.getAnimations === 'function' ? dlg.getAnimations({ subtree: true }) : [];
      if (animations.length > 0) {
        Promise.race([
          Promise.allSettled(animations.map((a) => a.finished)),
          new Promise((r) => setTimeout(r, 350)),
        ]).finally(() => {
          dlg.removeAttribute('data-closing');
          if (dlg.open) dlg.close();
          setShowModal(false);
        });
        return;
      }
      dlg.removeAttribute('data-closing');
    }
    dlg.close();
    setShowModal(false);
  }, []);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (showModal && !dlg.open) {
      if (typeof dlg.showModal === 'function') {
        dlg.showModal();
      } else {
        dlg.setAttribute('open', '');
      }
    }
  }, [showModal]);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    const onCancel = (e) => {
      e.preventDefault();
      closeModalGracefully();
    };
    const onClose = () => {
      dlg.returnValue = '';
      setShowModal(false);
    };
    let pressedOutside = false;
    const isOutside = (e) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onPointerDown = (e) => {
      pressedOutside = isOutside(e);
    };
    const onPointerUp = (e) => {
      if (pressedOutside && isOutside(e)) {
        closeModalGracefully();
      }
    };

    dlg.addEventListener('cancel', onCancel);
    dlg.addEventListener('close', onClose);
    if (!('closedBy' in (window.HTMLDialogElement?.prototype || {}))) {
      dlg.addEventListener('pointerdown', onPointerDown);
      dlg.addEventListener('pointerup', onPointerUp);
    }
    return () => {
      dlg.removeEventListener('cancel', onCancel);
      dlg.removeEventListener('close', onClose);
      dlg.removeEventListener('pointerdown', onPointerDown);
      dlg.removeEventListener('pointerup', onPointerUp);
    };
  }, [closeModalGracefully]);

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await api.post('/leads', {
        ...form,
        notes: `[Model: ${form.service_interest}] ${form.notes || ''}`.trim(),
      });
      toast.success('Inquiry received! We will call you within 15 minutes.');
      setSubmitted(true);
      if (showModal) closeModalGracefully();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit. Please check your details.');
    } finally {
      setSubmitting(false);
    }
  }

  const currentPhase =
    manualPhase !== null
      ? manualPhase
      : stageProgress < 0.25
        ? 0
        : stageProgress < 0.55
          ? 1
          : stageProgress < 0.82
            ? 2
            : 3;

  // Monthly Calculator Values
  const monthlyPerEmpGross = Math.round((avgAnnualCtcLakhs * 100000) / 12);
  const totalMonthlyPayroll = headcount * monthlyPerEmpGross;
  const estPfEsicPerEmp =
    Math.min(1800, Math.round(monthlyPerEmpGross * 0.5 * 0.12)) +
    (monthlyPerEmpGross <= 21000 ? Math.round(monthlyPerEmpGross * 0.04) : 0) +
    200;
  const estAnnualTaxPerEmp =
    simRegime === 'NEW'
      ? Math.max(0, avgAnnualCtcLakhs * 100000 <= 1275000 ? 0 : Math.round((avgAnnualCtcLakhs * 100000 - 1275000) * 0.18))
      : Math.max(0, avgAnnualCtcLakhs * 100000 <= 700000 ? 0 : Math.round((avgAnnualCtcLakhs * 100000 - 650000) * 0.2));
  const monthlyTdsPool = headcount * Math.round(estAnnualTaxPerEmp / 12);
  const monthlyStatutoryPool = headcount * estPfEsicPerEmp;
  const netDisbursalPool = Math.max(0, totalMonthlyPayroll - monthlyStatutoryPool - monthlyTdsPool);
  const netPct = totalMonthlyPayroll > 0 ? Math.round((netDisbursalPool / totalMonthlyPayroll) * 100) : 82;
  const statPct = totalMonthlyPayroll > 0 ? Math.max(4, Math.round((monthlyStatutoryPool / totalMonthlyPayroll) * 100)) : 8;
  const tdsPct = Math.max(0, 100 - netPct - statPct);
  const hoursSaved = Math.max(8, Math.round(headcount * 0.42));

  // Hero Differential Parallax
  const heroProgress = Math.min(1, scrollY / 580);
  const heroBgShift = scrollY * 0.12;
  const heroTitleShift = Math.min(48, scrollY * 0.22);
  const heroStageTilt = Math.max(0, 7 - heroProgress * 7);
  const heroStageScale = Math.min(1.02, 0.96 + heroProgress * 0.06);
  const heroFgChipLeft = scrollY * 0.18;
  const heroFgChipRight = scrollY * 0.26;
  const scrolledNav = scrollY > 28;
  const userHomePath = user?.role === 'EMPLOYEE' ? '/ess' : '/dashboard';

  const scrollToSection = (id) => {
    setMobileMenuOpen(false);
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="landing-root">
      {/* ── Top Scroll Progress Line ───────────────────────────────────────── */}
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          height: 3,
          width: `${scrollProgress}%`,
          background: 'linear-gradient(90deg, #10B981, #F2B84B)',
          zIndex: 9999,
          boxShadow: '0 0 14px rgba(16, 185, 129, 0.75)',
          transition: 'width 60ms linear',
        }}
      />

      {/* ── Morphing Floating Capsule Navigation ───────────────────────────── */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 120,
          padding: scrolledNav ? '10px 16px' : '16px 24px',
          transition: 'padding 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
        }}
      >
        <div
          style={{
            maxWidth: scrolledNav ? 1160 : 1240,
            margin: '0 auto',
            height: scrolledNav ? 60 : 68,
            padding: '0 20px',
            borderRadius: scrolledNav ? 9999 : 18,
            backgroundColor: scrolledNav ? 'rgba(6, 18, 14, 0.9)' : 'rgba(6, 18, 14, 0.65)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            border: scrolledNav ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(255, 255, 255, 0.14)',
            boxShadow: scrolledNav ? '0 16px 40px rgba(0, 0, 0, 0.45)' : 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            transition: 'all 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <BrandLogo mode="dark" size={30} withBadge={true} badgeText="HR & PAYROLL" />
          </div>

          <nav
            className="landing-desktop-nav"
            aria-label="Primary Navigation"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 24,
              fontSize: 13.5,
              fontWeight: 600,
              color: '#E2E8F0',
              whiteSpace: 'nowrap',
            }}
          >
            {[
              ['#usp', 'Our Models'],
              ['#engine', 'How It Works'],
              ['#modules', 'Features'],
              ['#calculator', 'Salary Calculator'],
              ['#security', 'Security'],
              ['#contact', 'Contact'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                style={{ color: '#E2E8F0', textDecoration: 'none', transition: 'color 0.2s' }}
                onMouseEnter={(e) => (e.currentTarget.style.color = '#34D399')}
                onMouseLeave={(e) => (e.currentTarget.style.color = '#E2E8F0')}
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="landing-desktop-nav" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {user ? (
              <button
                type="button"
                onClick={() => navigate(userHomePath)}
                style={{
                  backgroundColor: 'rgba(16, 185, 129, 0.18)',
                  color: '#D1FAE5',
                  borderRadius: 9999,
                  fontSize: 13,
                  fontWeight: 700,
                  padding: '8px 16px',
                  border: '1px solid rgba(16, 185, 129, 0.45)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>Open {user.role === 'EMPLOYEE' ? 'Staff Portal' : 'Dashboard'}</span>
                <ArrowRight size={14} color="#34D399" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/login')}
                style={{
                  background: 'rgba(255, 255, 255, 0.06)',
                  border: '1px solid rgba(255, 255, 255, 0.22)',
                  borderRadius: 9999,
                  color: '#FFFFFF',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: '8px 16px',
                  transition: 'border-color 0.2s, background-color 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#34D399';
                  e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.12)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.22)';
                  e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.06)';
                }}
              >
                Client Login
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowModal(true)}
              style={{
                backgroundColor: '#10B981',
                color: '#03130D',
                borderRadius: 9999,
                fontSize: 13,
                fontWeight: 800,
                padding: '9px 18px',
                border: 'none',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 7,
                boxShadow: '0 6px 20px rgba(16, 185, 129, 0.3)',
                transition: 'transform 0.2s ease, background-color 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-1px)';
                e.currentTarget.style.backgroundColor = '#34D399';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.backgroundColor = '#10B981';
              }}
            >
              <PhoneCall size={14} />
              Request Callback
            </button>
          </div>

          <button
            type="button"
            className="landing-mobile-menu-btn"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            style={{
              display: 'none',
              alignItems: 'center',
              justifyContent: 'center',
              width: 44,
              height: 44,
              borderRadius: 12,
              border: '1px solid rgba(255, 255, 255, 0.22)',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              color: '#FFFFFF',
              cursor: 'pointer',
            }}
            aria-label="Toggle navigation drawer"
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </header>

      {/* ── Mobile Slide-down Navigation Drawer ────────────────────────────── */}
      {mobileMenuOpen && (
        <div
          style={{
            position: 'fixed',
            top: 84,
            left: 16,
            right: 16,
            backgroundColor: 'rgba(6, 18, 14, 0.98)',
            backdropFilter: 'blur(20px)',
            border: '1px solid rgba(16, 185, 129, 0.3)',
            borderRadius: 20,
            padding: '22px 20px',
            zIndex: 119,
            boxShadow: '0 24px 60px rgba(0, 0, 0, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          {[
            ['usp', 'Software vs CA Outsourcing'],
            ['engine', 'How Payroll Works (4 Steps)'],
            ['modules', '2026 HR & Tax Features'],
            ['calculator', 'Monthly Salary Calculator'],
            ['security', 'Data Privacy & Security'],
            ['contact', 'Book Free Demo'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => scrollToSection(id)}
              style={{
                textAlign: 'left',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                color: '#FFFFFF',
                fontSize: 15,
                fontWeight: 700,
                padding: '10px 4px',
                cursor: 'pointer',
              }}
            >
              {label}
            </button>
          ))}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 8 }}>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                navigate(user ? userHomePath : '/login');
              }}
              style={{
                padding: '12px',
                borderRadius: 12,
                border: '1px solid rgba(255,255,255,0.25)',
                backgroundColor: 'rgba(255,255,255,0.08)',
                color: '#FFFFFF',
                fontWeight: 700,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {user ? `Open ${user.role === 'EMPLOYEE' ? 'Staff Portal' : 'Dashboard'}` : 'Client Login'}
            </button>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setShowModal(true);
              }}
              style={{
                padding: '13px',
                borderRadius: 12,
                border: 'none',
                backgroundColor: '#10B981',
                color: '#03130D',
                fontWeight: 800,
                fontSize: 14.5,
                cursor: 'pointer',
              }}
            >
              Request Callback
            </button>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          ACT 1: HERO — 4-PLANE DIMENSIONAL SPATIAL STAGE
      ═══════════════════════════════════════════════════════════════════════ */}
      <section
        style={{
          position: 'relative',
          paddingTop: 32,
          paddingBottom: 112,
          backgroundColor: 'var(--lp-void)',
          color: '#FFFFFF',
          overflow: 'hidden',
        }}
      >
        <div
          aria-hidden="true"
          className="lp-hero-grid-bg"
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translate3d(0, ${heroBgShift}px, 0)`,
            pointerEvents: 'none',
          }}
        />
        <div
          aria-hidden="true"
          className="lp-aurora-orb"
          style={{
            position: 'absolute',
            top: -160,
            left: '50%',
            width: 920,
            height: 520,
            borderRadius: '50%',
            background:
              'radial-gradient(circle at 40% 45%, rgba(16, 185, 129, 0.24) 0%, rgba(242, 184, 75, 0.09) 42%, rgba(4, 9, 7, 0) 72%)',
            filter: 'blur(30px)',
            pointerEvents: 'none',
          }}
        />

        <div style={{ maxWidth: 1240, margin: '0 auto', padding: '0 24px', position: 'relative', zIndex: 2 }}>
          {/* Hero Title Layer */}
          <div
            style={{
              textAlign: 'center',
              maxWidth: 960,
              margin: '0 auto 52px',
              transform: `translate3d(0, ${heroTitleShift}px, 0)`,
              opacity: Math.max(0.35, 1 - heroProgress * 0.4),
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '7px 16px',
                borderRadius: 9999,
                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                color: '#A7F3D0',
                fontSize: 12.5,
                fontWeight: 700,
                letterSpacing: '0.02em',
                marginBottom: 24,
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  backgroundColor: '#F2B84B',
                  boxShadow: '0 0 10px #F2B84B',
                }}
              />
              2026 Indian Labour Codes · Own-Bank Transfers · Backed by NH Associates (CA)
            </div>

            <h1
              style={{
                fontSize: 'clamp(40px, 6vw, 74px)',
                fontWeight: 900,
                letterSpacing: '-0.04em',
                lineHeight: 1.02,
                color: '#FFFFFF',
                margin: '0 auto 24px',
              }}
            >
              Run Indian Payroll in Minutes.{' '}
              <span style={{ color: '#34D399' }}>Zero Compliance Stress.</span>
            </h1>

            <p
              style={{
                fontSize: 'clamp(16px, 1.9vw, 19px)',
                color: '#CBD5E1',
                maxWidth: 680,
                margin: '0 auto 34px',
                lineHeight: 1.65,
                fontWeight: 500,
              }}
            >
              Automatically calculate monthly salaries, PF, ESIC, State PT, New Tax Regime TDS, and payslips — then pay staff straight from your own corporate bank. Use it in-house or let NH Associates manage everything for you.
            </p>

            <div className="hero-cta-group" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
              <button
                type="button"
                onClick={() => scrollToSection('contact')}
                style={{
                  backgroundColor: '#10B981',
                  color: '#03130D',
                  borderRadius: 9999,
                  fontSize: 15,
                  fontWeight: 800,
                  padding: '15px 30px',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  boxShadow: '0 14px 36px rgba(16, 185, 129, 0.35)',
                  transition: 'transform 0.2s ease, background-color 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.transform = 'translateY(-2px)';
                  e.currentTarget.style.backgroundColor = '#34D399';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.transform = 'translateY(0)';
                  e.currentTarget.style.backgroundColor = '#10B981';
                }}
              >
                Book a Free Demo
                <ArrowRight size={17} />
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('engine')}
                style={{
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  color: '#FFFFFF',
                  borderRadius: 9999,
                  fontSize: 14.5,
                  fontWeight: 700,
                  padding: '15px 26px',
                  border: '1px solid rgba(255, 255, 255, 0.24)',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  transition: 'border-color 0.2s, background-color 0.2s',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.45)';
                  e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.14)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.24)';
                  e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.08)';
                }}
              >
                See How It Works ↓
              </button>
            </div>
          </div>

          {/* Foreground Parallax Chips (Desktop Only) */}
          <div
            className="hero-floating-pill lp-mono"
            style={{
              position: 'absolute',
              top: 290,
              left: 14,
              transform: `translate3d(0, ${-heroFgChipLeft}px, 0)`,
              backgroundColor: 'rgba(8, 22, 16, 0.94)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(16, 185, 129, 0.45)',
              borderRadius: 14,
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 12,
              fontWeight: 600,
              color: '#D1FAE5',
              boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
              zIndex: 5,
            }}
          >
            <span style={{ width: 8, height: 8, borderRadius: '50%', backgroundColor: '#10B981' }} />
            EPFO ECR + FORM 24Q READY
          </div>

          <div
            className="hero-floating-pill lp-mono"
            style={{
              position: 'absolute',
              top: 360,
              right: 14,
              transform: `translate3d(0, ${-heroFgChipRight}px, 0)`,
              backgroundColor: 'rgba(8, 22, 16, 0.94)',
              backdropFilter: 'blur(12px)',
              border: '1px solid rgba(242, 184, 75, 0.45)',
              borderRadius: 14,
              padding: '10px 16px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: 12,
              fontWeight: 600,
              color: '#FEF3C7',
              boxShadow: '0 18px 40px rgba(0,0,0,0.45)',
              zIndex: 5,
            }}
          >
            <Landmark size={14} color="#F2B84B" />
            HDFC · ICICI · AXIS · SBI NEFT
          </div>

          {/* 3D Interactive Payroll Preview Console */}
          <div style={{ maxWidth: 1080, margin: '0 auto', perspective: 1500 }}>
            <div
              className="lp-spotlight-card"
              onMouseMove={handleSpotlightMove}
              style={{
                transform: `perspective(1500px) rotateX(${heroStageTilt}deg) scale(${heroStageScale})`,
                transformOrigin: 'center top',
                transition: 'transform 0.14s cubic-bezier(0.16, 1, 0.3, 1)',
                borderRadius: 24,
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: 'linear-gradient(165deg, #0D1B15 0%, #060C0A 100%)',
                boxShadow:
                  '0 45px 100px -20px rgba(0, 0, 0, 0.75), 0 0 0 1px rgba(16, 185, 129, 0.2)',
                overflow: 'hidden',
              }}
            >
              {/* Console Header */}
              <div
                style={{
                  padding: '14px 22px',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                  backgroundColor: 'rgba(255, 255, 255, 0.03)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: '#10B981',
                      boxShadow: '0 0 10px #10B981',
                    }}
                  />
                  <span className="lp-mono" style={{ fontSize: 12, fontWeight: 600, color: '#E2E8F0' }}>
                    SAMPLE COMPANY · PEREGRINE TECH PVT LTD
                  </span>
                </div>

                <div
                  role="tablist"
                  aria-label="Preview payroll dashboard tabs"
                  style={{
                    display: 'inline-flex',
                    backgroundColor: 'rgba(0, 0, 0, 0.45)',
                    borderRadius: 9999,
                    padding: 4,
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    gap: 4,
                    flexWrap: 'wrap',
                  }}
                >
                  {[
                    ['batch', '01 Monthly Salary Run'],
                    ['tax', '02 2026 Tax & Proofs'],
                    ['bank', '03 Bank Salary File'],
                  ].map(([key, label]) => {
                    const active = heroTab === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setHeroTab(key)}
                        className="lp-mono"
                        style={{
                          padding: '6px 12px',
                          borderRadius: 9999,
                          border: 'none',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                          backgroundColor: active ? '#10B981' : 'transparent',
                          color: active ? '#03130D' : '#CBD5E1',
                          transition: 'all 0.2s ease',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Console Body */}
              <div style={{ padding: '28px 28px 26px', position: 'relative', zIndex: 2 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end',
                    flexWrap: 'wrap',
                    gap: 18,
                    marginBottom: 24,
                  }}
                >
                  <div>
                    <div className="lp-mono" style={{ fontSize: 11.5, color: '#34D399', fontWeight: 700, letterSpacing: '0.06em' }}>
                      {heroTab === 'batch' && 'DECEMBER 2026 SALARY CYCLE · READY FOR PAYOUT'}
                      {heroTab === 'tax' && 'FY 2026-27 · NEW REGIME TAX & FORM 12BB VERIFICATION'}
                      {heroTab === 'bank' && 'TRANSFER STRAIGHT FROM YOUR OWN CORPORATE BANK'}
                    </div>
                    <div style={{ fontSize: 'clamp(22px, 2.8vw, 28px)', fontWeight: 800, color: '#FFFFFF', marginTop: 4, letterSpacing: '-0.02em' }}>
                      {heroTab === 'batch' && '428 Staff · Salary Batch #PL-2026-12'}
                      {heroTab === 'tax' && 'Automatic TDS & Tax-Saving Declarations'}
                      {heroTab === 'bank' && 'HDFC E-Net, ICICI CIB & Any Bank NEFT Sheet'}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                    <div
                      style={{
                        padding: '10px 16px',
                        borderRadius: 12,
                        backgroundColor: 'rgba(255, 255, 255, 0.06)',
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                      }}
                    >
                      <div style={{ fontSize: 11.5, color: '#CBD5E1' }}>
                        {heroTab === 'bank' ? 'Verified Bank Accounts' : 'Total Monthly CTC Pool'}
                      </div>
                      <div className="lp-mono" style={{ fontSize: 18, fontWeight: 700, color: '#FFFFFF', marginTop: 2 }}>
                        {heroTab === 'bank' ? '428 / 428 Verified' : '₹ 3,24,80,000'}
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '10px 16px',
                        borderRadius: 12,
                        backgroundColor: 'rgba(16, 185, 129, 0.16)',
                        border: '1px solid rgba(16, 185, 129, 0.4)',
                      }}
                    >
                      <div style={{ fontSize: 11.5, color: '#D1FAE5' }}>
                        {heroTab === 'tax' ? 'Employee Tax Saved' : 'Net Take-Home Payout'}
                      </div>
                      <div className="lp-mono" style={{ fontSize: 18, fontWeight: 700, color: '#6EE7B7', marginTop: 2 }}>
                        {heroTab === 'tax' ? '₹ 14,62,400' : '₹ 2,84,50,000'}
                      </div>
                    </div>
                  </div>
                </div>

                {heroTab === 'batch' && (
                  <div className="lp-hero-split" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 14 }}>
                    {[
                      { label: 'PF (EPF 12% EE+ER)', val: '₹ 18,40,200', note: 'EPFO ECR File Ready', accent: '#34D399' },
                      { label: 'ESIC & STATE PT', val: '₹ 2,99,950', note: '≤ ₹21K Wage Limit Checked', accent: '#7DD3FC' },
                      { label: 'INCOME TAX (TDS)', val: '₹ 16,12,000', note: '2026 New Regime Applied', accent: '#F2B84B' },
                      { label: 'EXPENSES & LOAN EMIs', val: '+₹ 2,14,450', note: 'Auto-Added / Recovered', accent: '#A7F3D0' },
                    ].map((cell) => (
                      <div
                        key={cell.label}
                        style={{
                          padding: '16px',
                          borderRadius: 14,
                          backgroundColor: 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid rgba(255, 255, 255, 0.12)',
                          borderTop: `3px solid ${cell.accent}`,
                        }}
                      >
                        <div className="lp-mono" style={{ fontSize: 11, fontWeight: 700, color: '#CBD5E1', letterSpacing: '0.04em' }}>
                          {cell.label}
                        </div>
                        <div className="lp-mono" style={{ fontSize: 19, fontWeight: 700, color: '#FFFFFF', marginTop: 6 }}>
                          {cell.val}
                        </div>
                        <div style={{ fontSize: 12, color: cell.accent, marginTop: 6, fontWeight: 600 }}>
                          ✓ {cell.note}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {heroTab === 'tax' && (
                  <div className="lp-hero-split" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
                    {[
                      { name: 'Up to ₹12.75L Income (Salaried)', regime: '2026 NEW TAX REGIME', tds: '₹ 0 Tax / mo', detail: '₹75,000 Standard Deduction + full rebate u/s 87A' },
                      { name: 'Form 12BB Proofs (HRA, 80C, NPS)', regime: 'STAFF PORTAL UPLOAD', tds: 'HR / CA Reviewed', detail: 'Employees submit rent & policy proofs from /ess' },
                      { name: 'Quarterly 24Q & Form 16', regime: 'AUTO TDS SPREAD', tds: 'Always Audit Ready', detail: 'Bonuses & arrears adjust remaining monthly TDS smoothly' },
                    ].map((card) => (
                      <div
                        key={card.name}
                        style={{
                          padding: '18px',
                          borderRadius: 14,
                          backgroundColor: 'rgba(255, 255, 255, 0.05)',
                          border: '1px solid rgba(242, 184, 75, 0.35)',
                        }}
                      >
                        <div className="lp-mono" style={{ fontSize: 11, color: '#F2B84B', fontWeight: 700 }}>
                          {card.regime}
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: '#FFFFFF', marginTop: 6 }}>{card.name}</div>
                        <div className="lp-mono" style={{ fontSize: 17, fontWeight: 700, color: '#6EE7B7', marginTop: 8 }}>
                          {card.tds}
                        </div>
                        <div style={{ fontSize: 12.5, color: '#CBD5E1', marginTop: 6, lineHeight: 1.5 }}>{card.detail}</div>
                      </div>
                    ))}
                  </div>
                )}

                {heroTab === 'bank' && (
                  <div className="lp-hero-split" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14 }}>
                    {[
                      { fmt: 'HDFC E-Net Salary Sheet', count: '212 Staff Transfers', sum: '₹ 1,42,10,000', tag: 'DIRECT PORTAL UPLOAD' },
                      { fmt: 'ICICI CIB Corporate File', count: '148 Staff Transfers', sum: '₹ 98,30,000', tag: 'NO PLATFORM WALLET FEE' },
                      { fmt: 'Axis / SBI / Standard NEFT', count: '68 Staff Transfers', sum: '₹ 44,10,000', tag: 'UTR TRACKING INCLUDED' },
                    ].map((bank) => (
                      <div
                        key={bank.fmt}
                        style={{
                          padding: '18px',
                          borderRadius: 14,
                          backgroundColor: 'rgba(16, 185, 129, 0.09)',
                          border: '1px solid rgba(16, 185, 129, 0.35)',
                        }}
                      >
                        <div className="lp-mono" style={{ fontSize: 11, color: '#6EE7B7', fontWeight: 700 }}>
                          {bank.tag}
                        </div>
                        <div style={{ fontSize: 15, fontWeight: 700, color: '#FFFFFF', marginTop: 6 }}>{bank.fmt}</div>
                        <div className="lp-mono" style={{ fontSize: 17, fontWeight: 700, color: '#FFFFFF', marginTop: 8 }}>
                          {bank.sum}
                        </div>
                        <div className="lp-mono" style={{ fontSize: 12, color: '#CBD5E1', marginTop: 6 }}>
                          {bank.count} · Download CSV & Pay
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  className="lp-mono"
                  style={{
                    marginTop: 20,
                    paddingTop: 14,
                    borderTop: '1px solid rgba(255, 255, 255, 0.1)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                    fontSize: 12,
                    color: '#CBD5E1',
                  }}
                >
                  <span>Zero per-transfer platform fees · Money stays in your company bank until you authorize</span>
                  <span style={{ color: '#6EE7B7', fontWeight: 700 }}>AUDIT LOGGED · #PL-2026-1284</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          ACT 2: OCCLUSION WIPE + KINETIC TICKER + DUAL MODEL ARCHITECTURE
      ═══════════════════════════════════════════════════════════════════════ */}
      <section
        id="usp"
        className="lp-curtain-section"
        style={{
          backgroundColor: 'var(--lp-paper)',
          color: '#0A110E',
          position: 'relative',
          zIndex: 4,
          boxShadow: '0 -30px 70px rgba(0, 0, 0, 0.45)',
        }}
      >
        {/* Kinetic Ticker Ribbon */}
        <div
          className="lp-marquee-wrapper"
          style={{
            borderBottom: '1px solid var(--lp-hairline-light)',
            backgroundColor: '#EAE7DD',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            overflow: 'hidden',
          }}
        >
          <div style={{ flex: 1, overflow: 'hidden', padding: '14px 0' }}>
            <div className="lp-marquee-track" data-paused={String(tickerPaused)}>
              {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
                <span
                  key={idx}
                  className="lp-mono"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 18,
                    paddingRight: 28,
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: '0.06em',
                    color: '#023326',
                    whiteSpace: 'nowrap',
                  }}
                >
                  <span>{item}</span>
                  <span style={{ color: '#D97706' }}>◆</span>
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTickerPaused((p) => !p)}
            aria-label={tickerPaused ? 'Play scrolling capability ribbon' : 'Pause scrolling capability ribbon'}
            style={{
              flexShrink: 0,
              margin: '0 14px',
              width: 34,
              height: 34,
              borderRadius: 9999,
              border: '1px solid rgba(10, 17, 14, 0.22)',
              backgroundColor: '#FFFFFF',
              color: '#0A110E',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            {tickerPaused ? <Play size={13} /> : <Pause size={13} />}
          </button>
        </div>

        {/* Dual-Model Explanation */}
        <div style={{ maxWidth: 1240, margin: '0 auto', padding: '96px 24px' }}>
          <div
            className="scroll-animate lp-dual-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)',
              gap: 56,
              alignItems: 'start',
            }}
          >
            <div>
              <div className="lp-mono" style={{ fontSize: 12, fontWeight: 700, color: '#047857', letterSpacing: '0.06em', marginBottom: 14 }}>
                TWO WAYS TO USE PLOY.PE
              </div>
              <h2
                style={{
                  fontSize: 'clamp(34px, 4.4vw, 52px)',
                  fontWeight: 900,
                  letterSpacing: '-0.035em',
                  lineHeight: 1.08,
                  color: '#0A110E',
                  marginBottom: 22,
                }}
              >
                Use the software yourself, or let our CAs run everything.
              </h2>
              <p style={{ fontSize: 16.5, color: '#334155', lineHeight: 1.65, maxWidth: '58ch', marginBottom: 30 }}>
                Most payroll apps only give you software, leaving HR teams worried about PF or tax mistakes. Traditional accountants still ask for messy Excel sheets over email.{' '}
                <strong style={{ color: '#023326' }}>NH Associates combines both:</strong> modern HR & payroll automation, plus Chartered Accountant execution whenever you want it.
              </p>

              <div
                role="tablist"
                aria-label="Choose between self-serve software and CA managed service"
                style={{
                  display: 'inline-flex',
                  padding: 5,
                  borderRadius: 16,
                  backgroundColor: '#E2DFD5',
                  gap: 6,
                  marginBottom: 24,
                  flexWrap: 'wrap',
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={modelTab === 'saas'}
                  onClick={() => setModelTab('saas')}
                  style={{
                    padding: '11px 18px',
                    borderRadius: 12,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13.5,
                    fontWeight: 800,
                    backgroundColor: modelTab === 'saas' ? '#023326' : 'transparent',
                    color: modelTab === 'saas' ? '#FFFFFF' : '#1E293B',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    transition: 'all 0.2s ease',
                  }}
                >
                  <Laptop size={15} />
                  Option A · Software Only
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={modelTab === 'managed'}
                  onClick={() => setModelTab('managed')}
                  style={{
                    padding: '11px 18px',
                    borderRadius: 12,
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13.5,
                    fontWeight: 800,
                    backgroundColor: modelTab === 'managed' ? '#023326' : 'transparent',
                    color: modelTab === 'managed' ? '#FFFFFF' : '#1E293B',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    transition: 'all 0.2s ease',
                  }}
                >
                  <Briefcase size={15} />
                  Option B · Managed by Our CAs
                </button>
              </div>

              <div
                style={{
                  padding: '18px 20px',
                  borderRadius: 14,
                  borderLeft: '4px solid #059669',
                  backgroundColor: '#FFFFFF',
                  boxShadow: '0 8px 24px rgba(10, 17, 14, 0.06)',
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 800, color: '#023326' }}>
                  ⇄ Switch Models Anytime Without Changing Systems
                </div>
                <p style={{ fontSize: 13.5, color: '#334155', marginTop: 4, lineHeight: 1.55 }}>
                  Start with our CA team running your payroll while your company grows, and hand it over to your in-house HR team later on the exact same dashboard.
                </p>
              </div>
            </div>

            {/* Active Track Card */}
            <div
              style={{
                backgroundColor: modelTab === 'managed' ? '#023326' : '#FFFFFF',
                color: modelTab === 'managed' ? '#FFFFFF' : '#0A110E',
                borderRadius: 24,
                padding: '36px 34px',
                border: modelTab === 'managed' ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(10, 17, 14, 0.14)',
                boxShadow: '0 28px 60px -15px rgba(2, 51, 38, 0.22)',
                transition: 'all 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 18 }}>
                <span
                  className="lp-mono"
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '5px 12px',
                    borderRadius: 9999,
                    backgroundColor: modelTab === 'managed' ? 'rgba(16, 185, 129, 0.2)' : '#E6F4EA',
                    color: modelTab === 'managed' ? '#A7F3D0' : '#023326',
                  }}
                >
                  {modelTab === 'managed' ? 'OPTION B · DONE-FOR-YOU PAYROLL' : 'OPTION A · IN-HOUSE HR & FINANCE'}
                </span>
                {modelTab === 'managed' ? <Briefcase size={22} color="#34D399" /> : <Laptop size={22} color="#023326" />}
              </div>

              <h3
                style={{
                  fontSize: 27,
                  fontWeight: 900,
                  letterSpacing: '-0.025em',
                  marginBottom: 10,
                  color: modelTab === 'managed' ? '#FFFFFF' : '#0A110E',
                }}
              >
                {modelTab === 'managed' ? 'Managed Payroll by NH Associates' : 'Ploy.pe Self-Serve Software'}
              </h3>
              <p
                style={{
                  fontSize: 14.5,
                  lineHeight: 1.6,
                  color: modelTab === 'managed' ? '#D1FAE5' : '#334155',
                  marginBottom: 26,
                }}
              >
                {modelTab === 'managed'
                  ? 'Our Chartered Accountants prepare monthly payroll, check tax declarations, generate your bank transfer sheet, and file PF, ESIC, PT & TDS returns on time.'
                  : 'Empower your own HR and Finance team with automated Indian payroll calculations, Employee Portal, Letterhead Studio, and bank payout files.'}
              </p>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 13, marginBottom: 30 }}>
                {(modelTab === 'managed'
                  ? [
                      'Dedicated Chartered Accountant team handles your monthly salary cycle',
                      'On-time EPFO ECR, ESIC, State Professional Tax & Form 24Q TDS filings',
                      'Ready bank transfer sheet for your approval — zero penalty worries',
                      'Employee tax proof checks (Form 12BB), Form 16 & audit support',
                      'Full Employee Self-Service portal (/ess) for staff payslips & leaves',
                    ]
                  : [
                      '2026 Indian Wage Code & Statutory Engine (PF, ESIC, PT, LWF & TDS)',
                      'Separate company workspaces — ideal for multi-branch firms & CAs',
                      'Direct bank payment files (HDFC E-Net, ICICI CIB, Axis, SBI, NEFT)',
                      'Expenses, Salary Advance EMIs, Consultant TDS & Full & Final exits',
                      'Custom PDF Offer & Experience Letters + Employee Self-Service portal',
                    ]
                ).map((point) => (
                  <div key={point} style={{ display: 'flex', alignItems: 'flex-start', gap: 11, fontSize: 14 }}>
                    <CheckCircle2
                      size={17}
                      color={modelTab === 'managed' ? '#34D399' : '#059669'}
                      style={{ flexShrink: 0, marginTop: 2 }}
                    />
                    <span style={{ color: modelTab === 'managed' ? '#FFFFFF' : '#0F172A' }}>{point}</span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({
                    ...prev,
                    service_interest: modelTab === 'managed' ? 'MANAGED_OUTSOURCING' : 'SOFTWARE_LICENSE',
                  }));
                  scrollToSection('contact');
                }}
                style={{
                  width: '100%',
                  padding: '15px 20px',
                  borderRadius: 14,
                  border: 'none',
                  cursor: 'pointer',
                  fontSize: 14.5,
                  fontWeight: 800,
                  backgroundColor: modelTab === 'managed' ? '#10B981' : '#023326',
                  color: modelTab === 'managed' ? '#03130D' : '#FFFFFF',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                }}
              >
                {modelTab === 'managed' ? 'Let NH Associates Run My Payroll' : 'Get Ploy.pe Software for My Team'}
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          ACT 3: THE ENGINEERED PEAK — PINNED 4-STEP PAYROLL WALKTHROUGH
      ═══════════════════════════════════════════════════════════════════════ */}
      <section
        id="engine"
        ref={stageRef}
        className="lp-pinned-outer"
        style={{
          backgroundColor: '#FFFFFF',
          color: '#0A110E',
          borderTop: '1px solid rgba(10, 17, 14, 0.1)',
        }}
      >
        <div className="lp-pinned-sticky">
          <div style={{ maxWidth: 1240, margin: '0 auto', width: '100%' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16, marginBottom: 32 }}>
              <div>
                <div className="lp-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 700, color: '#047857', letterSpacing: '0.06em' }}>
                  <Cpu size={14} />
                  HOW MONTHLY PAYROLL WORKS
                </div>
                <h2 style={{ fontSize: 'clamp(28px, 3.8vw, 44px)', fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.1, marginTop: 8, color: '#0A110E' }}>
                  4 clear steps from joining to salary transfer.
                </h2>
              </div>

              {manualPhase !== null && (
                <button
                  type="button"
                  onClick={() => setManualPhase(null)}
                  className="lp-mono"
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    padding: '7px 14px',
                    borderRadius: 9999,
                    border: '1px solid #059669',
                    backgroundColor: '#ECFDF5',
                    color: '#023326',
                    cursor: 'pointer',
                  }}
                >
                  ↻ Sync With Scroll
                </button>
              )}
            </div>

            <div className="engine-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 440px) 1fr', gap: 44, alignItems: 'center' }}>
              {/* Left 4 Steps */}
              <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: 24,
                    top: 22,
                    bottom: 22,
                    width: 2,
                    backgroundColor: '#CBD5E1',
                  }}
                >
                  <div
                    style={{
                      width: '100%',
                      height: `${(manualPhase !== null ? (manualPhase + 1) / 4 : Math.max(0.08, stageProgress)) * 100}%`,
                      backgroundColor: '#059669',
                      transition: 'height 0.16s ease-out',
                    }}
                  />
                </div>

                {PINNED_PHASES.map((phase, idx) => {
                  const active = currentPhase === idx;
                  return (
                    <button
                      key={phase.step}
                      type="button"
                      onClick={() => setManualPhase(idx)}
                      style={{
                        position: 'relative',
                        zIndex: 1,
                        textAlign: 'left',
                        display: 'flex',
                        gap: 14,
                        padding: '13px 16px',
                        borderRadius: 14,
                        border: active ? '1px solid #10B981' : '1px solid transparent',
                        backgroundColor: active ? '#ECFDF5' : 'transparent',
                        cursor: 'pointer',
                        transition: 'all 0.25s ease',
                      }}
                    >
                      <span
                        className="lp-mono"
                        style={{
                          width: 32,
                          height: 32,
                          borderRadius: '50%',
                          flexShrink: 0,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 12,
                          fontWeight: 800,
                          backgroundColor: active ? '#023326' : '#F8FAFC',
                          color: active ? '#34D399' : '#334155',
                          border: active ? '2px solid #10B981' : '1.5px solid #94A3B8',
                        }}
                      >
                        {phase.step}
                      </span>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: active ? '#023326' : '#1E293B' }}>
                          {phase.short}
                        </div>
                        {active && (
                          <div style={{ fontSize: 13.5, color: '#334155', marginTop: 4, lineHeight: 1.55 }}>
                            {phase.desc}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Dark Viewport (Explicit White/Light Text Only!) */}
              <div
                style={{
                  borderRadius: 24,
                  backgroundColor: '#06110D',
                  color: '#FFFFFF',
                  padding: '32px',
                  minHeight: 440,
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  boxShadow: '0 30px 70px -15px rgba(2, 51, 38, 0.28)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingBottom: 16, borderBottom: '1px solid rgba(255,255,255,0.12)' }}>
                  <span className="lp-mono" style={{ fontSize: 12, fontWeight: 700, color: '#6EE7B7' }}>
                    STEP {PINNED_PHASES[currentPhase].step} · {PINNED_PHASES[currentPhase].short.toUpperCase()}
                  </span>
                  <span className="lp-mono" style={{ fontSize: 11, padding: '4px 10px', borderRadius: 9999, backgroundColor: 'rgba(16,185,129,0.2)', color: '#D1FAE5' }}>
                    SYSTEM PREVIEW
                  </span>
                </div>

                <div style={{ margin: '24px 0', flex: 1 }}>
                  <h3 style={{ fontSize: 22, fontWeight: 800, letterSpacing: '-0.02em', marginBottom: 18, color: '#FFFFFF' }}>
                    {PINNED_PHASES[currentPhase].title}
                  </h3>

                  {currentPhase === 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {[
                        { name: 'Rahul Sharma · EMP-101', meta: 'PAN Verified · HDFC0001234', badge: 'OFFER LETTER SENT' },
                        { name: 'Priya Nair · EMP-102', meta: 'UAN Active · MacBook Pro Assigned', badge: 'ONBOARDED' },
                        { name: 'Amit Verma · EMP-103', meta: 'ESIC Eligible · Policy Signed', badge: 'VERIFIED' },
                      ].map((row) => (
                        <div
                          key={row.name}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '12px 16px',
                            borderRadius: 12,
                            backgroundColor: 'rgba(255, 255, 255, 0.06)',
                            border: '1px solid rgba(255, 255, 255, 0.12)',
                            gap: 10,
                          }}
                        >
                          <div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: '#FFFFFF' }}>{row.name}</div>
                            <div className="lp-mono" style={{ fontSize: 12, color: '#CBD5E1', marginTop: 2 }}>{row.meta}</div>
                          </div>
                          <span className="lp-mono" style={{ fontSize: 11, fontWeight: 700, color: '#6EE7B7', backgroundColor: 'rgba(16,185,129,0.16)', padding: '4px 10px', borderRadius: 6, whiteSpace: 'nowrap' }}>
                            ✓ {row.badge}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {currentPhase === 1 && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                      {[
                        { k: 'EPF (Employee + Employer)', v: '₹ 3,49,200', s: '12% with ₹15,000 cap logic' },
                        { k: 'ESIC Health Coverage', v: '₹ 38,400', s: 'Auto-applies up to ₹21,000/mo' },
                        { k: 'State Professional Tax + LWF', v: '₹ 42,800', s: 'MH (incl. Feb ₹300), KA, TN' },
                        { k: '2026 New Regime Income Tax', v: '₹ 4,12,000', s: '₹12.75L tax-free limit aware' },
                      ].map((box) => (
                        <div key={box.k} style={{ padding: 15, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(16,185,129,0.3)' }}>
                          <div style={{ fontSize: 12, color: '#CBD5E1' }}>{box.k}</div>
                          <div className="lp-mono" style={{ fontSize: 20, fontWeight: 700, color: '#FFFFFF', marginTop: 4 }}>{box.v}</div>
                          <div style={{ fontSize: 11.5, color: '#6EE7B7', marginTop: 4 }}>{box.s}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {currentPhase === 2 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                      {[
                        { k: 'Employee Travel & Expense Bills', v: '₹ 64,200 Added', tag: 'Tax-Free Reimbursement' },
                        { k: 'Salary Advance Monthly EMIs', v: '-₹ 25,000 Recovered', tag: 'Auto Loan Tracking' },
                        { k: 'Consultants & Freelancers', v: '₹ 4,20,000 (TDS 10%)', tag: 'Sec 194C / 194J Ready' },
                        { k: 'Leaving Staff Full & Final (F&F)', v: 'Gratuity + Leave Pay', tag: 'Laptop Return Verified' },
                      ].map((item) => (
                        <div key={item.k} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', gap: 10 }}>
                          <div>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#FFFFFF' }}>{item.k}</div>
                            <div className="lp-mono" style={{ fontSize: 11.5, color: '#FDE68A', marginTop: 2 }}>{item.tag}</div>
                          </div>
                          <div className="lp-mono" style={{ fontSize: 13, fontWeight: 700, color: '#6EE7B7', whiteSpace: 'nowrap' }}>{item.v}</div>
                        </div>
                      ))}
                    </div>
                  )}

                  {currentPhase === 3 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                      <div style={{ padding: 18, borderRadius: 14, backgroundColor: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(16, 185, 129, 0.45)' }}>
                        <div className="lp-mono" style={{ fontSize: 11.5, color: '#A7F3D0', fontWeight: 700 }}>BANK TRANSFER FILE READY · BATCH #8812</div>
                        <div className="lp-mono" style={{ fontSize: 24, fontWeight: 800, color: '#FFFFFF', marginTop: 6 }}>₹ 40,50,400 · READY TO PAY</div>
                        <div style={{ fontSize: 13, color: '#ECFDF5', marginTop: 4 }}>Upload directly to HDFC E-Net, ICICI CIB, Axis, SBI, or any bank NEFT portal</div>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                        <div style={{ padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#FFFFFF' }}>UTR Reconciliation</div>
                          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 4 }}>Save bank UTR reference numbers for proof</div>
                        </div>
                        <div style={{ padding: 14, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)' }}>
                          <div style={{ fontSize: 13, fontWeight: 700, color: '#FFFFFF' }}>EPFO ECR & PDF Payslips</div>
                          <div style={{ fontSize: 12, color: '#CBD5E1', marginTop: 4 }}>Instant portal upload files + staff slips</div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="lp-mono" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#CBD5E1', paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.12)' }}>
                  <span>EVERY CALCULATION SAVED FOR AUDIT</span>
                  <span style={{ color: '#6EE7B7', fontWeight: 700 }}>STEP {currentPhase + 1} OF 4</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          ACT 4: HORIZONTAL CAPABILITIES RAIL
      ═══════════════════════════════════════════════════════════════════════ */}
      <section
        id="modules"
        ref={railOuterRef}
        className="lp-horizontal-outer"
        style={{ backgroundColor: 'var(--lp-void)', color: '#FFFFFF' }}
      >
        <div className="lp-horizontal-sticky">
          <div style={{ maxWidth: 1240, margin: '0 auto 28px', padding: '0 24px', width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 16 }}>
            <div>
              <div className="lp-mono" style={{ fontSize: 12, fontWeight: 700, color: '#F2B84B', letterSpacing: '0.07em', marginBottom: 10 }}>
                COMPLETE HR & PAYROLL SUITE
              </div>
              <h2 style={{ fontSize: 'clamp(28px, 3.8vw, 46px)', fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.08, color: '#FFFFFF' }}>
                Everything an Indian HR team needs in 2026.
              </h2>
            </div>

            <div className="lp-mono" style={{ fontSize: 12, color: '#CBD5E1', display: 'flex', alignItems: 'center', gap: 12 }}>
              <span>MODULE</span>
              <div style={{ width: 96, height: 4, borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${Math.max(12, railProgress * 100)}%`, backgroundColor: '#10B981', transition: 'width 60ms linear' }} />
              </div>
              <span style={{ color: '#6EE7B7' }}>0{Math.min(6, Math.max(1, Math.round(railProgress * 5) + 1))} / 06</span>
            </div>
          </div>

          <div ref={railTrackRef} className="lp-horizontal-rail">
            {CAPABILITY_MODULES.map((mod) => (
              <article
                key={mod.code}
                className="lp-rail-card lp-spotlight-card"
                onMouseMove={handleSpotlightMove}
                style={{
                  borderRadius: 22,
                  padding: '30px 28px',
                  background: 'linear-gradient(170deg, #0E1D17 0%, #07100C 100%)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ position: 'relative', zIndex: 2 }}>
                  <div className="lp-mono" style={{ fontSize: 11.5, fontWeight: 700, color: '#34D399', letterSpacing: '0.06em', marginBottom: 16 }}>
                    {mod.code}
                  </div>
                  <h3 style={{ fontSize: 23, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.2, marginBottom: 12, color: '#FFFFFF' }}>
                    {mod.title}
                  </h3>
                  <p style={{ fontSize: 14.5, color: '#CBD5E1', lineHeight: 1.65 }}>
                    {mod.desc}
                  </p>
                </div>

                <div style={{ position: 'relative', zIndex: 2, paddingTop: 20, borderTop: '1px solid rgba(255, 255, 255, 0.12)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <div className="lp-mono" style={{ fontSize: 10.5, color: '#CBD5E1' }}>2026 STANDARD</div>
                    <div className="lp-mono" style={{ fontSize: 13.5, fontWeight: 700, color: '#F2B84B', marginTop: 2 }}>{mod.metric}</div>
                  </div>
                  <span className="lp-mono" style={{ fontSize: 10.5, padding: '5px 10px', borderRadius: 9999, backgroundColor: 'rgba(255,255,255,0.1)', color: '#F8FAFC', whiteSpace: 'nowrap' }}>
                    {mod.tag}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          ACT 5: INTERACTIVE SALARY & TAKE-HOME CALCULATOR
      ═══════════════════════════════════════════════════════════════════════ */}
      <section id="calculator" style={{ padding: '104px 24px', backgroundColor: 'var(--lp-paper)', color: '#0A110E' }}>
        <div className="scroll-animate" style={{ maxWidth: 1180, margin: '0 auto' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: 20, marginBottom: 42 }}>
            <div>
              <div className="lp-mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 700, color: '#047857', letterSpacing: '0.06em', marginBottom: 10 }}>
                <SlidersHorizontal size={14} />
                MONTHLY SALARY & TAKE-HOME ESTIMATOR
              </div>
              <h2 style={{ fontSize: 'clamp(30px, 4vw, 46px)', fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.1, color: '#0A110E' }}>
                Estimate monthly payout, PF & TDS in seconds.
              </h2>
            </div>
            <p style={{ maxWidth: 440, fontSize: 15, color: '#334155', lineHeight: 1.6 }}>
              Move the sliders to match your company size and average CTC to see exact net pay, statutory deductions, and HR hours saved.
            </p>
          </div>

          <div
            className="lp-signature-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.25fr)',
              gap: 32,
              backgroundColor: '#FFFFFF',
              borderRadius: 26,
              padding: '36px',
              border: '1px solid rgba(10, 17, 14, 0.14)',
              boxShadow: '0 24px 60px rgba(10, 17, 14, 0.08)',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 28, justifyContent: 'center' }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <label htmlFor="headcount-slider" style={{ fontSize: 14, fontWeight: 800, color: '#0A110E' }}>
                    Number of Employees
                  </label>
                  <span className="lp-mono" style={{ fontSize: 15, fontWeight: 800, color: '#023326' }}>
                    {headcount} Staff
                  </span>
                </div>
                <input
                  id="headcount-slider"
                  type="range"
                  min="10"
                  max="2000"
                  step="10"
                  value={headcount}
                  onChange={(e) => setHeadcount(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#023326', cursor: 'pointer' }}
                />
                <div className="lp-mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#475569', marginTop: 4 }}>
                  <span>10</span>
                  <span>500</span>
                  <span>1,000</span>
                  <span>2,000</span>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
                  <label htmlFor="ctc-slider" style={{ fontSize: 14, fontWeight: 800, color: '#0A110E' }}>
                    Average Yearly Package (CTC)
                  </label>
                  <span className="lp-mono" style={{ fontSize: 15, fontWeight: 800, color: '#023326' }}>
                    ₹ {avgAnnualCtcLakhs} Lakhs / yr
                  </span>
                </div>
                <input
                  id="ctc-slider"
                  type="range"
                  min="6"
                  max="36"
                  step="1"
                  value={avgAnnualCtcLakhs}
                  onChange={(e) => setAvgAnnualCtcLakhs(Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#023326', cursor: 'pointer' }}
                />
                <div className="lp-mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: '#475569', marginTop: 4 }}>
                  <span>₹6L</span>
                  <span>₹12.75L Tax-Free</span>
                  <span>₹24L</span>
                  <span>₹36L</span>
                </div>
              </div>

              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: '#0A110E', marginBottom: 10 }}>
                  Income Tax Regime (FY 2026-27)
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  {[
                    ['NEW', '2026 New Regime (Tax-free ≤ ₹12.75L)'],
                    ['OLD', 'Old Regime (HRA & 80C)'],
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setSimRegime(key)}
                      style={{
                        padding: '11px 12px',
                        borderRadius: 12,
                        border: simRegime === key ? '2px solid #023326' : '1px solid #94A3B8',
                        backgroundColor: simRegime === key ? '#023326' : '#F8FAFC',
                        color: simRegime === key ? '#FFFFFF' : '#0F172A',
                        fontSize: 12.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              style={{
                backgroundColor: '#06110D',
                color: '#FFFFFF',
                borderRadius: 20,
                padding: '28px 30px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 24,
              }}
            >
              <div>
                <div className="lp-mono" style={{ fontSize: 11.5, color: '#6EE7B7', letterSpacing: '0.06em' }}>
                  ESTIMATED MONTHLY GROSS PAYROLL
                </div>
                <div className="lp-mono" style={{ fontSize: 'clamp(28px, 3.6vw, 38px)', fontWeight: 800, marginTop: 6, color: '#FFFFFF' }}>
                  ₹ {(totalMonthlyPayroll / 100000).toFixed(2)} Lakhs / mo
                </div>
              </div>

              <div>
                <div style={{ height: 18, borderRadius: 9999, overflow: 'hidden', display: 'flex', gap: 3, backgroundColor: 'rgba(255,255,255,0.12)', padding: 2 }}>
                  <div
                    title="Net Salary Paid to Bank"
                    style={{
                      width: `${netPct}%`,
                      backgroundColor: '#10B981',
                      borderRadius: '9999px 0 0 9999px',
                      transition: 'width 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  />
                  <div
                    title="PF + ESIC + PT"
                    style={{
                      width: `${statPct}%`,
                      backgroundColor: '#38BDF8',
                      transition: 'width 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
                    }}
                  />
                  {tdsPct > 0 && (
                    <div
                      title="Income Tax TDS"
                      style={{
                        width: `${tdsPct}%`,
                        backgroundColor: '#F2B84B',
                        borderRadius: '0 9999px 9999px 0',
                        transition: 'width 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
                      }}
                    />
                  )}
                </div>

                <div className="lp-mono" style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10, marginTop: 12, fontSize: 12 }}>
                  <span style={{ color: '#6EE7B7' }}>● Staff Take-Home ({netPct}%)</span>
                  <span style={{ color: '#BAE6FD' }}>● PF + ESIC + PT ({statPct}%)</span>
                  <span style={{ color: '#FDE68A' }}>● Income Tax TDS ({tdsPct}%)</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, paddingTop: 18, borderTop: '1px solid rgba(255,255,255,0.14)' }}>
                <div>
                  <div style={{ fontSize: 12, color: '#CBD5E1' }}>Paid to Bank Accounts</div>
                  <div className="lp-mono" style={{ fontSize: 18, fontWeight: 700, color: '#6EE7B7', marginTop: 4 }}>
                    ₹{(netDisbursalPool / 100000).toFixed(1)}L
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: '#CBD5E1' }}>Monthly TDS Tax</div>
                  <div className="lp-mono" style={{ fontSize: 18, fontWeight: 700, color: '#F2B84B', marginTop: 4 }}>
                    ₹{(monthlyTdsPool / 100000).toFixed(2)}L
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 12, color: '#CBD5E1' }}>HR Time Saved</div>
                  <div className="lp-mono" style={{ fontSize: 18, fontWeight: 700, color: '#FFFFFF', marginTop: 4 }}>
                    {hoursSaved} hrs/mo
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          PRIVACY, CONFIDENTIALITY & RELIABILITY METRICS
      ═══════════════════════════════════════════════════════════════════════ */}
      <section
        id="security"
        style={{
          padding: '104px 24px',
          backgroundColor: 'var(--lp-void)',
          color: '#FFFFFF',
          borderTop: '1px solid var(--lp-hairline-dark)',
        }}
      >
        <div className="scroll-animate" style={{ maxWidth: 1240, margin: '0 auto' }}>
          <div style={{ textAlign: 'center', maxWidth: 800, margin: '0 auto 56px' }}>
            <div
              className="lp-mono"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                fontWeight: 700,
                color: '#6EE7B7',
                padding: '6px 14px',
                borderRadius: 9999,
                backgroundColor: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(16, 185, 129, 0.35)',
                marginBottom: 18,
              }}
            >
              <Lock size={13} />
              DATA PRIVACY & 100% CONFIDENTIALITY
            </div>
            <h2 style={{ fontSize: 'clamp(30px, 4.2vw, 48px)', fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.1, color: '#FFFFFF' }}>
              Your employee salary & bank details stay strictly private.
            </h2>
          </div>

          <div
            className="lp-vault-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
              gap: 28,
              marginBottom: 72,
            }}
          >
            {[
              {
                icon: ShieldCheck,
                title: 'Protected by CA Non-Disclosure Ethics',
                code: 'DPDP ACT + NDA READY',
                desc: 'Your company payroll, CTC figures, and tax filings are covered by signed confidentiality agreements. Data is never shared or used for ads.',
              },
              {
                icon: Users,
                title: 'Strict Role Access Controls',
                code: 'ADMIN · VIEWER · STAFF LOGIN',
                desc: 'Only authorized directors and HR admins see full bank accounts and PAN numbers. Read-only viewers see masked numbers (XXXX7890), and staff only see their own payslips.',
              },
              {
                icon: FileCheck2,
                title: 'Separate Workspace Per Company',
                code: '100% DATA ISOLATION',
                desc: 'Each client entity stays strictly separated in its own workspace so salaries, expense bills, loans, and bank sheets never mix across companies.',
              },
              {
                icon: Clock,
                title: 'Complete Activity History for Audits',
                code: 'FULL AUDIT TRAIL',
                desc: 'Every salary edit, password reset, bank file download, and UTR update is permanently logged with the user name and exact timestamp.',
              },
            ].map((pillar, idx) => {
              const Icon = pillar.icon;
              const active = activeVaultIdx === idx;
              return (
                <div
                  key={pillar.title}
                  onMouseEnter={() => setActiveVaultIdx(idx)}
                  onClick={() => setActiveVaultIdx(idx)}
                  style={{
                    padding: '28px',
                    borderRadius: 20,
                    backgroundColor: active ? 'rgba(16, 185, 129, 0.12)' : 'rgba(255, 255, 255, 0.04)',
                    border: active ? '1px solid rgba(16, 185, 129, 0.55)' : '1px solid rgba(255, 255, 255, 0.14)',
                    transition: 'all 0.25s ease',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                    <div
                      style={{
                        width: 42,
                        height: 42,
                        borderRadius: 12,
                        backgroundColor: 'rgba(16, 185, 129, 0.18)',
                        color: '#6EE7B7',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Icon size={20} />
                    </div>
                    <span className="lp-mono" style={{ fontSize: 11, color: '#CBD5E1', fontWeight: 600 }}>{pillar.code}</span>
                  </div>
                  <h3 style={{ fontSize: 19, fontWeight: 800, marginBottom: 8, color: '#FFFFFF' }}>{pillar.title}</h3>
                  <p style={{ fontSize: 14.5, color: '#CBD5E1', lineHeight: 1.65 }}>{pillar.desc}</p>
                </div>
              );
            })}
          </div>

          <div
            id="stats"
            ref={statsRef}
            style={{
              padding: '38px 32px',
              borderRadius: 24,
              background: 'linear-gradient(125deg, #062119 0%, #023326 100%)',
              border: '1px solid rgba(16, 185, 129, 0.4)',
            }}
          >
            <div id="stats-section" className="scroll-animate" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 28 }}>
              {[
                { num: `${accuracyCount}%`, label: 'Statutory Accuracy', sub: 'PF, ESIC, PT & 2026 Income Tax' },
                { num: `< ${timeCount} Mins`, label: 'Monthly Payroll Run', sub: 'From attendance sync to bank file' },
                { num: '5 Banks', label: 'Ready Salary Sheets', sub: 'HDFC, ICICI, Axis, SBI & NEFT' },
                { num: '₹0', label: 'Extra Payout Fee', sub: 'Transfer directly from your bank' },
              ].map((stat) => (
                <div key={stat.label} style={{ borderLeft: '2px solid #34D399', paddingLeft: 18 }}>
                  <div className="lp-mono" style={{ fontSize: 'clamp(34px, 4vw, 48px)', fontWeight: 800, color: '#FFFFFF', letterSpacing: '-0.03em' }}>
                    {stat.num}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#D1FAE5', marginTop: 4 }}>{stat.label}</div>
                  <div style={{ fontSize: 13, color: '#A7F3D0', marginTop: 4 }}>{stat.sub}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════════════════════════════════════════════════════════
          ACT 6: CLOSING CONSULTATION STAGE
      ═══════════════════════════════════════════════════════════════════════ */}
      <section
        id="contact"
        style={{
          padding: '104px 24px',
          background: 'linear-gradient(180deg, #023326 0%, #04150F 100%)',
          color: '#FFFFFF',
        }}
      >
        <div className="scroll-animate" style={{ maxWidth: 880, margin: '0 auto', textAlign: 'center' }}>
          <div className="lp-mono" style={{ fontSize: 12, fontWeight: 700, color: '#6EE7B7', letterSpacing: '0.06em', marginBottom: 14 }}>
            GET STARTED WITH PLOY.PE
          </div>
          <h2 style={{ fontSize: 'clamp(32px, 4.5vw, 52px)', fontWeight: 900, letterSpacing: '-0.03em', lineHeight: 1.1, marginBottom: 18, color: '#FFFFFF' }}>
            Upgrade from Excel sheets to automated payroll.
          </h2>
          <p style={{ fontSize: 16.5, color: '#D1FAE5', maxWidth: 620, margin: '0 auto 44px', lineHeight: 1.65 }}>
            Share your details below for a personalized demo or managed CA onboarding plan. Our team calls back within 15 minutes.
          </p>

          {!submitted ? (
            <form
              onSubmit={handleSubmit}
              style={{
                backgroundColor: '#FFFFFF',
                color: '#0A110E',
                borderRadius: 24,
                padding: '36px',
                textAlign: 'left',
                boxShadow: '0 32px 70px rgba(0, 0, 0, 0.35)',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 18, marginBottom: 18 }}>
                <div>
                  <label htmlFor="lead-name" style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E293B', marginBottom: 6 }}>
                    Full Name *
                  </label>
                  <input
                    id="lead-name"
                    type="text"
                    required
                    placeholder="e.g. Rajesh Kumar"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
                  />
                </div>
                <div>
                  <label htmlFor="lead-email" style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E293B', marginBottom: 6 }}>
                    Work Email *
                  </label>
                  <input
                    id="lead-email"
                    type="email"
                    required
                    placeholder="e.g. rajesh@company.com"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
                  />
                </div>
                <div>
                  <label htmlFor="lead-phone" style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E293B', marginBottom: 6 }}>
                    Mobile / WhatsApp Number *
                  </label>
                  <input
                    id="lead-phone"
                    type="tel"
                    required
                    placeholder="e.g. +91 98765 43210"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
                  />
                </div>
                <div>
                  <label htmlFor="lead-company" style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E293B', marginBottom: 6 }}>
                    Company Name *
                  </label>
                  <input
                    id="lead-company"
                    type="text"
                    required
                    placeholder="e.g. Apex Technologies Ltd."
                    value={form.company_name}
                    onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                    style={{ width: '100%', padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 18, marginBottom: 24 }}>
                <div>
                  <label htmlFor="lead-interest" style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E293B', marginBottom: 6 }}>
                    How would you like to use Ploy.pe? *
                  </label>
                  <select
                    id="lead-interest"
                    value={form.service_interest}
                    onChange={(e) => setForm({ ...form, service_interest: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1.5px solid #023326',
                      backgroundColor: '#F0FDF4',
                      color: '#023326',
                      fontWeight: 700,
                      fontSize: 14,
                    }}
                  >
                    <option value="SOFTWARE_LICENSE">Software Only (For My HR Team)</option>
                    <option value="MANAGED_OUTSOURCING">Managed Payroll (NH Associates CAs Run It)</option>
                    <option value="HYBRID">Not Sure — Advise Me</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="lead-size" style={{ display: 'block', fontSize: 13, fontWeight: 700, color: '#1E293B', marginBottom: 6 }}>
                    Team Size
                  </label>
                  <select
                    id="lead-size"
                    value={form.team_size}
                    onChange={(e) => setForm({ ...form, team_size: e.target.value })}
                    style={{
                      width: '100%',
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: '1px solid #94A3B8',
                      backgroundColor: '#FFFFFF',
                      color: '#0F172A',
                      fontSize: 14,
                    }}
                  >
                    <option value="1-20">1 - 20 Employees</option>
                    <option value="21-50">21 - 50 Employees</option>
                    <option value="51-200">51 - 200 Employees</option>
                    <option value="201-1000">201 - 1,000 Employees</option>
                    <option value="1000+">1,000+ Employees</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%',
                  padding: '16px',
                  borderRadius: 12,
                  border: 'none',
                  backgroundColor: '#023326',
                  color: '#FFFFFF',
                  fontSize: 15.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 10,
                }}
              >
                {submitting ? 'Submitting Request...' : 'Request Free Demo & Callback'}
                <ArrowUpRight size={18} color="#34D399" />
              </button>
            </form>
          ) : (
            <div
              style={{
                backgroundColor: 'rgba(16, 185, 129, 0.16)',
                borderRadius: 24,
                padding: '48px 32px',
                border: '1px solid rgba(16, 185, 129, 0.45)',
              }}
            >
              <div
                style={{
                  width: 56,
                  height: 56,
                  borderRadius: '50%',
                  backgroundColor: '#10B981',
                  color: '#03130D',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 18px',
                }}
              >
                <Check size={30} />
              </div>
              <h3 style={{ fontSize: 28, fontWeight: 900, marginBottom: 10, color: '#FFFFFF' }}>Callback Scheduled!</h3>
              <p style={{ color: '#ECFDF5', fontSize: 15.5, maxWidth: 500, margin: '0 auto' }}>
                Thank you, {form.name}. An NH Associates specialist will call you at {form.phone} shortly.
              </p>
            </div>
          )}
        </div>
      </section>

      {/* ── Editorial Footer ───────────────────────────────────────────────── */}
      <footer style={{ padding: '44px 24px', backgroundColor: '#040907', borderTop: '1px solid rgba(255,255,255,0.12)' }}>
        <div style={{ maxWidth: 1240, margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 20 }}>
          <BrandLogo mode="dark" size={28} withSub={true} />
          <div className="lp-mono" style={{ fontSize: 12, color: '#CBD5E1' }}>
            GURUGRAM · DELHI NCR · MUMBAI · BENGALURU
          </div>
          <div style={{ fontSize: 13, color: '#CBD5E1' }}>
            © {new Date().getFullYear()} Ploy.pe by NH Associates.
          </div>
        </div>
      </footer>

      {/* ── Accessible Native <dialog> Callback Modal ──────────────────────── */}
      <dialog
        ref={dialogRef}
        className="lp-dialog"
        closedby="any"
        aria-labelledby={dialogTitleId}
      >
        <div style={{ padding: '32px 34px', position: 'relative', backgroundColor: '#FFFFFF', color: '#0A110E' }}>
          <button
            type="button"
            onClick={closeModalGracefully}
            aria-label="Close callback dialog"
            style={{
              position: 'absolute',
              top: 18,
              right: 18,
              width: 34,
              height: 34,
              borderRadius: 9999,
              border: '1px solid #CBD5E1',
              backgroundColor: '#F8FAFC',
              color: '#0F172A',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={16} />
          </button>

          <h1 id={dialogTitleId} style={{ fontSize: 22, fontWeight: 900, color: '#0A110E', marginBottom: 6 }}>
            Request Direct Callback
          </h1>
          <p style={{ fontSize: 13.5, color: '#334155', marginBottom: 22, lineHeight: 1.55 }}>
            Enter your contact details and our specialist will call you within 15 minutes.
          </p>

          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13 }}>
            <input
              type="text"
              required
              autoFocus
              placeholder="Full Name *"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
            />
            <input
              type="email"
              required
              placeholder="Work Email *"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
            />
            <input
              type="tel"
              required
              placeholder="Mobile / WhatsApp Number *"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
            />
            <input
              type="text"
              required
              placeholder="Company Name *"
              value={form.company_name}
              onChange={(e) => setForm({ ...form, company_name: e.target.value })}
              style={{ padding: '12px 14px', borderRadius: 10, border: '1px solid #94A3B8', fontSize: 14, color: '#0F172A', backgroundColor: '#FFFFFF' }}
            />
            <button
              type="submit"
              disabled={submitting}
              style={{
                marginTop: 6,
                padding: '14px',
                borderRadius: 12,
                backgroundColor: '#023326',
                color: '#FFFFFF',
                fontWeight: 800,
                fontSize: 14.5,
                border: 'none',
                cursor: 'pointer',
              }}
            >
              {submitting ? 'Submitting...' : 'Submit Callback Request'}
            </button>
          </form>
        </div>
      </dialog>
    </div>
  );
}
