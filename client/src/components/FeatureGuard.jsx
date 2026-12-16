import { useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldOff, ArrowLeft } from 'lucide-react';
import { useFeatures } from '../context/FeatureContext';
import { AuthContext } from '../context/AuthContext';
import { FEATURE_DEFINITIONS } from '../utils/features';

export default function FeatureGuard({ feature, children }) {
  const navigate = useNavigate();
  const auth = useContext(AuthContext);
  const { isEnabled, loading } = useFeatures();

  if (loading) {
    return (
      <div className="loading-page" style={{ minHeight: 300 }}>
        <div className="spinner" style={{ width: 28, height: 28 }} />
      </div>
    );
  }

  const featureList = Array.isArray(feature) ? feature : [feature];
  const allowed = featureList.some((key) => isEnabled(key));

  if (!allowed) {
    const isEmployee = auth?.user?.role === 'EMPLOYEE';
    const labels = featureList
      .map((key) => FEATURE_DEFINITIONS.find((f) => f.key === key)?.label)
      .filter(Boolean);
    const moduleLabel = labels.length === 1 ? labels[0] : labels.join(' / ');
    const backPath = isEmployee ? '/ess' : '/dashboard';
    const backLabel = isEmployee ? 'Back to Self-Service Portal' : 'Back to Dashboard';

    return (
      <div style={{ maxWidth: 520, margin: '64px auto', padding: '0 16px' }}>
        <div className="card" style={{ textAlign: 'center', padding: '36px 28px' }}>
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 12,
              background: 'rgba(239, 68, 68, 0.12)',
              color: 'var(--danger, #ef4444)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <ShieldOff size={24} />
          </div>
          <h2 style={{ fontSize: 20, marginBottom: 8 }}>Module Disabled</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-muted)', marginBottom: 22, lineHeight: 1.55 }}>
            {moduleLabel ? (
              <>
                <strong>{moduleLabel}</strong> is currently disabled for this workspace by your administrator.
              </>
            ) : (
              'This module is currently disabled for this workspace by your administrator.'
            )}
          </p>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate(backPath)}
          >
            <ArrowLeft size={15} /> {backLabel}
          </button>
        </div>
      </div>
    );
  }

  return children;
}
