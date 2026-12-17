import { useState } from 'react';
import api from '../services/api';
import { X, Save, AlertCircle } from 'lucide-react';
import toast from 'react-hot-toast';

export default function EditEmployeeModal({ employee, isOpen, onClose, onUpdated }) {
  const currentSalary = employee?.salary_histories?.[0];
  const initialCtc = currentSalary ? currentSalary.annual_ctc : '';
  const initialStartDate = employee?.start_date
    ? new Date(employee.start_date).toISOString().split('T')[0]
    : '';

  const [form, setForm] = useState({
    name: employee?.name || '',
    roll_no: employee?.roll_no || '',
    designation: employee?.designation || '',
    department: employee?.department || '',
    email: employee?.email || '',
    start_date: initialStartDate,
    annual_ctc: initialCtc,
    tax_regime: employee?.tax_regime || 'NEW',
    status: employee?.status || 'ACTIVE',
    pan: employee?.pan || '',
    uan: employee?.uan || '',
    esic_number: employee?.esic_number || '',
    aadhaar_last4: employee?.aadhaar_last4 || '',
    bank_name: employee?.bank_name || '',
    bank_account_no: employee?.bank_account_no || '',
    bank_ifsc: employee?.bank_ifsc || '',
    bank_account_type: employee?.bank_account_type || 'SAVINGS',
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen || !employee) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!form.name.trim()) {
      setError('Employee name is required.');
      return;
    }
    if (!form.roll_no.trim()) {
      setError('Roll No is required.');
      return;
    }
    if (!form.designation.trim()) {
      setError('Designation is required.');
      return;
    }
    if (!form.start_date) {
      setError('Start date is required.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.patch(`/employees/${employee.id}`, {
        name: form.name.trim(),
        roll_no: form.roll_no.trim(),
        designation: form.designation.trim(),
        department: form.department.trim() || null,
        email: form.email.trim() || null,
        start_date: form.start_date,
        tax_regime: form.tax_regime,
        status: form.status,
        annual_ctc: form.annual_ctc ? Number(form.annual_ctc) : undefined,
        pan: form.pan.trim() || null,
        uan: form.uan.trim() || null,
        esic_number: form.esic_number.trim() || null,
        aadhaar_last4: form.aadhaar_last4.trim() || null,
        bank_name: form.bank_name.trim() || null,
        bank_account_no: form.bank_account_no.trim() || null,
        bank_ifsc: form.bank_ifsc.trim() || null,
        bank_account_type: form.bank_account_type || 'SAVINGS',
      });

      toast.success(`Employee "${form.name}" updated successfully!`);
      if (onUpdated) onUpdated(res.data.data);
      onClose();
    } catch (err) {
      const fieldErrors = Array.isArray(err.response?.data?.errors)
        ? err.response.data.errors.map((item) => item.message).filter(Boolean)
        : [];
      const msg =
        fieldErrors.length > 0
          ? fieldErrors.join(' · ')
          : err.response?.data?.message || 'Failed to update employee details.';
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-content"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 640 }}
      >
        <div className="modal-header">
          <div>
            <h2 className="modal-title" style={{ fontSize: 18 }}>Edit Employee Details</h2>
            <p className="modal-subtitle">
              Modify personal details, roll no, department, or tax regime for <strong>{employee.name}</strong>
            </p>
          </div>
          <button
            type="button"
            className="btn btn-icon btn-ghost btn-sm"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            {error && (
              <div className="alert alert-danger" style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <AlertCircle size={15} />
                <span>{error}</span>
              </div>
            )}

            <div className="form-grid">
              <div className="form-group">
                <label className="form-label">Full Name <span className="required">*</span></label>
                <input
                  type="text"
                  className="form-input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Roll No / Employee ID <span className="required">*</span></label>
                <input
                  type="text"
                  className="form-input"
                  value={form.roll_no}
                  onChange={(e) => setForm({ ...form, roll_no: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Designation <span className="required">*</span></label>
                <input
                  type="text"
                  className="form-input"
                  value={form.designation}
                  onChange={(e) => setForm({ ...form, designation: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Department</label>
                <input
                  type="text"
                  className="form-input"
                  value={form.department}
                  onChange={(e) => setForm({ ...form, department: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Email Address</label>
                <input
                  type="email"
                  className="form-input"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label className="form-label">Date of Joining <span className="required">*</span></label>
                <input
                  type="date"
                  className="form-input"
                  value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Annual CTC (₹)</label>
                <input
                  type="number"
                  className="form-input"
                  value={form.annual_ctc}
                  min={1}
                  onChange={(e) => setForm({ ...form, annual_ctc: e.target.value })}
                  placeholder="e.g. 600000"
                />
              </div>

              <div className="form-group">
                <label className="form-label">Status</label>
                <select
                  className="form-select"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive / Resigned</option>
                </select>
              </div>
            </div>

            {/* Tax Regime */}
            <div className="form-group" style={{ marginTop: 4 }}>
              <label className="form-label">Tax Regime <span className="required">*</span></label>
              <div className="radio-group" style={{ display: 'flex', gap: 16 }}>
                {[
                  { value: 'NEW', label: 'New Tax Regime (Default)' },
                  { value: 'OLD', label: 'Old Tax Regime (Exemptions)' },
                ].map((opt) => (
                  <label
                    key={opt.value}
                    className={`radio-option ${form.tax_regime === opt.value ? 'selected' : ''}`}
                    style={{ flex: 1, padding: '10px 14px' }}
                  >
                    <input
                      type="radio"
                      name="tax_regime_edit"
                      value={opt.value}
                      checked={form.tax_regime === opt.value}
                      onChange={() => setForm({ ...form, tax_regime: opt.value })}
                    />
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{opt.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Bank & Statutory Identifiers */}
            <div style={{ paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 10 }}>
                Statutory IDs & Bank Details
              </div>
              <div className="form-grid">
                <div className="form-group">
                  <label className="form-label">PAN</label>
                  <input className="form-input" value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" />
                </div>
                <div className="form-group">
                  <label className="form-label">UAN (EPF)</label>
                  <input className="form-input" value={form.uan} onChange={(e) => setForm({ ...form, uan: e.target.value })} placeholder="12-digit UAN" />
                </div>
                <div className="form-group">
                  <label className="form-label">ESIC Number</label>
                  <input className="form-input" value={form.esic_number} onChange={(e) => setForm({ ...form, esic_number: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Aadhaar (Last 4)</label>
                  <input className="form-input" maxLength={4} value={form.aadhaar_last4} onChange={(e) => setForm({ ...form, aadhaar_last4: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">Bank Name</label>
                  <input className="form-input" value={form.bank_name} onChange={(e) => setForm({ ...form, bank_name: e.target.value })} placeholder="e.g. HDFC Bank" />
                </div>
                <div className="form-group">
                  <label className="form-label">Account Number</label>
                  <input className="form-input" value={form.bank_account_no} onChange={(e) => setForm({ ...form, bank_account_no: e.target.value })} />
                </div>
                <div className="form-group">
                  <label className="form-label">IFSC Code</label>
                  <input className="form-input" value={form.bank_ifsc} onChange={(e) => setForm({ ...form, bank_ifsc: e.target.value.toUpperCase() })} placeholder="HDFC0001234" />
                </div>
                <div className="form-group">
                  <label className="form-label">Account Type</label>
                  <select className="form-select" value={form.bank_account_type} onChange={(e) => setForm({ ...form, bank_account_type: e.target.value })}>
                    <option value="SAVINGS">Savings</option>
                    <option value="CURRENT">Current</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          <div className="modal-footer" style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={loading}
            >
              {loading ? (
                <><div className="spinner" style={{ width: 14, height: 14 }} /> Saving...</>
              ) : (
                <><Save size={15} /> Save Changes</>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
