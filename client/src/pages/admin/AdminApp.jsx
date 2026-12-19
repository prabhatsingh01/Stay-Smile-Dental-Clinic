import { Route, Routes } from 'react-router-dom';
import AdminLayout from '../../components/admin/AdminLayout.jsx';
import Dashboard from './Dashboard.jsx';
import { PatientForm, PatientHistory, PatientProfile, PatientsList } from './Patients.jsx';
import Appointments, { CalendarView } from './Appointments.jsx';
import Treatments from './Treatments.jsx';
import { InvoiceForm, InvoicesList, InvoiceView, Outstanding } from './Billing.jsx';
import Payments from './Payments.jsx';
import Reports from './Reports.jsx';
import Notifications from './Notifications.jsx';
import Enquiries from './Enquiries.jsx';
import Settings from './Settings.jsx';
import { Empty } from '../../components/admin/ui.jsx';
import { Link } from 'react-router-dom';

export default function AdminApp() {
  return (
    <Routes>
        <Route element={<AdminLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="patients" element={<PatientsList />} />
          <Route path="patients/new" element={<PatientForm />} />
          <Route path="patients/:id" element={<PatientProfile />} />
          <Route path="patients/:id/edit" element={<PatientForm />} />
          <Route path="patient-history" element={<PatientHistory />} />
          <Route path="appointments" element={<Appointments />} />
          <Route path="calendar" element={<CalendarView />} />
          <Route path="follow-ups" element={<Appointments forcedView="followups" />} />
          <Route path="treatments" element={<Treatments />} />
          <Route path="billing" element={<InvoicesList />} />
          <Route path="billing/new" element={<InvoiceForm />} />
          <Route path="billing/:id" element={<InvoiceView />} />
          <Route path="billing/:id/edit" element={<InvoiceForm />} />
          <Route path="payments" element={<Payments />} />
          <Route path="outstanding" element={<Outstanding />} />
          <Route path="reports" element={<Reports />} />
          <Route path="enquiries" element={<Enquiries />} />
          <Route path="notifications" element={<Notifications />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<Empty title="Page not found" action={<Link to="/admin" className="btn-primary">Back to dashboard</Link>} />} />
        </Route>
    </Routes>
  );
}
