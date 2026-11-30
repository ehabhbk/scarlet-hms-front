const fs = require('fs');
const p = 'src/pages/ReceptionPage.tsx';
let s = fs.readFileSync(p, 'utf8');
const startMarker = "        <Field label={locale === 'ar' ? 'الطبيب' : 'Doctor'}>";
const start = s.indexOf(startMarker);
if (start === -1) { console.log('start not found'); process.exit(1); }
const addKindIdx = s.indexOf('open={Boolean(addKind)}');
if (addKindIdx === -1) { console.log('addKind not found'); process.exit(1); }
// end at the </Modal> immediately before addKind modal
const end = s.lastIndexOf('</Modal>', addKindIdx);
if (end === -1) { console.log('end not found'); process.exit(1); }
const endPos = end + '</Modal>'.length;
const neu = `        <div className="space-y-3">
          <Field label={locale === 'ar' ? 'الطبيب' : 'Doctor'}>
            <Select value={defaultDoctorId} onChange={(event) => setDefaultDoctorId(event.target.value)}>
              <option value="">{locale === 'ar' ? 'بدون طبيب افتراضي' : 'No default doctor'}</option>
              {allDepartmentDoctors
                .filter((member) => member.department_id === defaultDoctorDepartment?.department_id && member.roles.some((role) => role.name !== 'nurse'))
                .map((doctor) => (
                  <option key={doctor.id} value={doctor.id}>
                    {doctor.is_online ? '🟢' : '🔴'} {doctor.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label={locale === 'ar' ? 'الممرضة' : 'Nurse'}>
            <Select value={defaultNurseId} onChange={(event) => setDefaultNurseId(event.target.value)}>
              <option value="">{locale === 'ar' ? 'بدون ممرضة افتراضية' : 'No default nurse'}</option>
              {allDepartmentDoctors
                .filter((member) => member.department_id === defaultDoctorDepartment?.department_id && member.roles.some((role) => role.name === 'nurse'))
                .map((nurse) => (
                  <option key={nurse.id} value={nurse.id}>
                    {nurse.is_online ? '🟢' : '🔴'} {nurse.name}
                  </option>
                ))}
            </Select>
          </Field>
        </div>
        <p className="mt-2 text-xs text-ink-muted">
          {locale === 'ar'
            ? 'النقطة الخضراء تعني أن الموظف مسجل دخول حاليًا، والحمراء تعني غير مسجل. يظهر طبيب/ممرضة القسم فقط.'
            : 'Green dot means currently logged in; red means not. Only department staff are shown.'}
        </p>
`;
s = s.slice(0, start) + neu + s.slice(endPos);
fs.writeFileSync(p, s);
console.log('OK');
