/* ==========================================================================
   Student Attendance Monitoring System — Application Logic
   Storage: Browser LocalStorage (sams_students, sams_attendance, sams_undo_stack)
   ========================================================================== */

const STORAGE_KEYS = {
  STUDENTS: 'sams_students',
  ATTENDANCE: 'sams_attendance',
  UNDO: 'sams_undo_stack',
  SESSION: 'sams_session',
};

const DEMO_CREDENTIALS = {
  username: 'admin',
  password: 'admin123',
};

const VALID_STATUSES = ['PRESENT', 'ABSENT', 'LATE'];

/* --------------------------------------------------------------------------
   Utility Helpers
   -------------------------------------------------------------------------- */

function getTodayISO() {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getOffsetDateISO(daysAgo) {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function generateId(prefix = 'id') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatReadableDate(isoDate) {
  if (!isoDate) return '--';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dateObj = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(dateObj);
}

function formatShortDate(isoDate) {
  const [, m, d] = isoDate.split('-');
  return `${m}/${d}`;
}

function formatTime(isoTimestamp) {
  if (!isoTimestamp) return '--';
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) return '--';
  return new Intl.DateTimeFormat('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function formatPercent(part, total) {
  if (!total) return '0%';
  return `${Math.round((part / total) * 100)}%`;
}

/* --------------------------------------------------------------------------
   LocalStorage Persistence Layer
   -------------------------------------------------------------------------- */

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
    return true;
  } catch {
    showToast('Unable to save changes to LocalStorage.', 'error');
    return false;
  }
}

function getStudents() {
  const list = readStorage(STORAGE_KEYS.STUDENTS, []);
  return Array.isArray(list) ? list : [];
}

function saveStudents(students) {
  return writeStorage(STORAGE_KEYS.STUDENTS, students);
}

function getAttendanceRecords() {
  const list = readStorage(STORAGE_KEYS.ATTENDANCE, []);
  return Array.isArray(list) ? list : [];
}

function saveAttendanceRecords(records) {
  return writeStorage(STORAGE_KEYS.ATTENDANCE, records);
}

function getUndoStack() {
  const list = readStorage(STORAGE_KEYS.UNDO, []);
  return Array.isArray(list) ? list : [];
}

function saveUndoStack(stack) {
  return writeStorage(STORAGE_KEYS.UNDO, stack.slice(-25));
}

function getSession() {
  const sess = readStorage(STORAGE_KEYS.SESSION, null);
  if (sess && sess.authenticated === true && typeof sess.username === 'string') {
    return sess;
  }
  return null;
}

function setSession(username) {
  return writeStorage(STORAGE_KEYS.SESSION, {
    authenticated: true,
    username,
    loggedInAt: new Date().toISOString(),
  });
}

function clearSession() {
  try {
    localStorage.removeItem(STORAGE_KEYS.SESSION);
  } catch {
    // ignore storage errors on logout
  }
}

function enforceAuthGuard() {
  const page = document.body?.dataset?.page;
  const session = getSession();

  if (page === 'login') {
    if (session) {
      window.location.replace('index.html');
      return false;
    }
    return true;
  }

  if (!session) {
    window.location.replace('login.html');
    return false;
  }

  return true;
}

/* --------------------------------------------------------------------------
   Shared UI Components: Sidebar, Clock, Toast, Confirmation Modal, Logout
   -------------------------------------------------------------------------- */

function initSharedChrome() {
  const menuToggleBtn = document.getElementById('menuToggleBtn');
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const logoutBtn = document.getElementById('logoutBtn');
  const userLabel = document.getElementById('sidebarUserLabel');

  const session = getSession();
  if (userLabel && session) {
    userLabel.textContent = `Signed in as ${session.username}`;
  }

  logoutBtn?.addEventListener('click', () => {
    clearSession();
    window.location.replace('login.html');
  });

  const closeSidebar = () => {
    sidebar?.classList.remove('open');
    backdrop?.classList.remove('open');
  };

  menuToggleBtn?.addEventListener('click', () => {
    sidebar?.classList.toggle('open');
    backdrop?.classList.toggle('open');
  });

  backdrop?.addEventListener('click', closeSidebar);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeSidebar();
    }
  });

  startLiveClock();
}

function startLiveClock() {
  const clockEl = document.getElementById('liveClock');
  const dashboardDateEl = document.getElementById('dashboardDateLabel');

  const update = () => {
    const now = new Date();
    if (clockEl) {
      clockEl.textContent = new Intl.DateTimeFormat('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }).format(now);
    }
    if (dashboardDateEl) {
      dashboardDateEl.textContent = new Intl.DateTimeFormat('en-US', {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      }).format(now);
    }
  };

  update();
  setInterval(update, 1000);
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast ${type}`;

  let iconSvg = `
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <circle cx="12" cy="12" r="10"></circle>
      <line x1="12" y1="16" x2="12" y2="12"></line>
      <line x1="12" y1="8" x2="12.01" y2="8"></line>
    </svg>`;
  if (type === 'success') {
    iconSvg = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path>
        <polyline points="22 4 12 14.01 9 11.01"></polyline>
      </svg>`;
  } else if (type === 'error') {
    iconSvg = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="15" y1="9" x2="9" y2="15"></line>
        <line x1="9" y1="9" x2="15" y2="15"></line>
      </svg>`;
  }

  const iconWrap = document.createElement('span');
  iconWrap.className = 'toast-icon';
  iconWrap.innerHTML = iconSvg;

  const textWrap = document.createElement('div');
  textWrap.className = 'toast-content';
  textWrap.textContent = message;

  toast.appendChild(iconWrap);
  toast.appendChild(textWrap);
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3600);
}

function renderStatusTagHtml(status) {
  if (status === 'PRESENT') {
    return `<span class="status-tag present">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
      PRESENT
    </span>`;
  }
  if (status === 'ABSENT') {
    return `<span class="status-tag absent">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
      ABSENT
    </span>`;
  }
  if (status === 'LATE') {
    return `<span class="status-tag late">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
      LATE
    </span>`;
  }
  return `<span class="status-tag unmarked">UNMARKED</span>`;
}

let confirmCallback = null;

function initConfirmModal() {
  const modal = document.getElementById('confirmModal');
  if (!modal) return;

  const closeBtn = document.getElementById('closeConfirmBtn');
  const cancelBtn = document.getElementById('cancelConfirmBtn');
  const proceedBtn = document.getElementById('proceedConfirmBtn');

  const close = () => {
    modal.classList.remove('open');
    confirmCallback = null;
  };

  closeBtn?.addEventListener('click', close);
  cancelBtn?.addEventListener('click', close);
  modal.addEventListener('click', (event) => {
    if (event.target === modal) close();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal.classList.contains('open')) close();
  });

  proceedBtn?.addEventListener('click', () => {
    const fn = confirmCallback;
    close();
    if (typeof fn === 'function') fn();
  });
}

function openConfirmModal({ title, message, confirmLabel = 'Delete', onConfirm }) {
  const modal = document.getElementById('confirmModal');
  const titleEl = document.getElementById('confirmTitle');
  const messageEl = document.getElementById('confirmMessage');
  const proceedBtn = document.getElementById('proceedConfirmBtn');

  if (!modal) return;
  if (titleEl) titleEl.textContent = title;
  if (messageEl) messageEl.textContent = message;
  if (proceedBtn) proceedBtn.textContent = confirmLabel;
  confirmCallback = onConfirm;
  modal.classList.add('open');
}

/* --------------------------------------------------------------------------
   Page 1: Dashboard (index.html)
   -------------------------------------------------------------------------- */

function initDashboardPage() {
  let chartDays = 7;

  const rangeGroup = document.getElementById('chartRangeGroup');
  rangeGroup?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-range]');
    if (!btn) return;
    chartDays = Number(btn.dataset.range) || 7;
    rangeGroup.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderDashboardChart(chartDays);
  });

  renderDashboardMetrics();
  renderDashboardChart(chartDays);
  renderRecentActivity();
}

function renderDashboardMetrics() {
  const students = getStudents();
  const attendance = getAttendanceRecords();
  const today = getTodayISO();

  const studentIdsSet = new Set(students.map((s) => s.id));
  const todayRecords = attendance.filter(
    (rec) => rec.date === today && studentIdsSet.has(rec.studentInternalId)
  );

  const present = todayRecords.filter((r) => r.status === 'PRESENT').length;
  const absent = todayRecords.filter((r) => r.status === 'ABSENT').length;
  const late = todayRecords.filter((r) => r.status === 'LATE').length;
  const total = students.length;
  const marked = present + absent + late;
  const unmarked = Math.max(0, total - marked);

  document.getElementById('kpiTotalStudents').textContent = String(total);
  document.getElementById('kpiTotalMeta').textContent =
    total === 1 ? '1 student registered' : `${total} students registered`;

  document.getElementById('kpiPresentToday').textContent = String(present);
  document.getElementById('kpiPresentMeta').textContent = `${formatPercent(present, total)} of roster`;

  document.getElementById('kpiAbsentToday').textContent = String(absent);
  document.getElementById('kpiAbsentMeta').textContent = `${formatPercent(absent, total)} of roster`;

  document.getElementById('kpiLateToday').textContent = String(late);
  document.getElementById('kpiLateMeta').textContent = `${formatPercent(late, total)} of roster`;

  // Attendance Summary Panel
  const attendedCount = present + late;
  const attendanceRate = total > 0 ? Math.round((attendedCount / total) * 100) : 0;

  document.getElementById('summaryRate').textContent = `${attendanceRate}%`;
  document.getElementById('summaryCaption').textContent = `${marked} of ${total} marked today`;

  const presentPct = total > 0 ? (present / total) * 100 : 0;
  const latePct = total > 0 ? (late / total) * 100 : 0;
  const absentPct = total > 0 ? (absent / total) * 100 : 0;

  document.getElementById('barPresent').style.width = `${presentPct}%`;
  document.getElementById('barLate').style.width = `${latePct}%`;
  document.getElementById('barAbsent').style.width = `${absentPct}%`;

  document.getElementById('breakdownPresent').textContent = `${present} ${present === 1 ? 'student' : 'students'}`;
  document.getElementById('breakdownLate').textContent = `${late} ${late === 1 ? 'student' : 'students'}`;
  document.getElementById('breakdownAbsent').textContent = `${absent} ${absent === 1 ? 'student' : 'students'}`;
  document.getElementById('breakdownUnmarked').textContent = `${unmarked} ${unmarked === 1 ? 'student' : 'students'}`;
}

function renderDashboardChart(daysCount) {
  const svg = document.getElementById('attendanceChartSvg');
  const tooltip = document.getElementById('chartTooltip');
  if (!svg) return;

  const students = getStudents();
  const validStudentIds = new Set(students.map((s) => s.id));
  const attendance = getAttendanceRecords().filter((r) => validStudentIds.has(r.studentInternalId));

  const series = [];
  for (let i = daysCount - 1; i >= 0; i--) {
    const dateStr = getOffsetDateISO(i);
    const dayRecords = attendance.filter((r) => r.date === dateStr);
    const present = dayRecords.filter((r) => r.status === 'PRESENT').length;
    const late = dayRecords.filter((r) => r.status === 'LATE').length;
    const absent = dayRecords.filter((r) => r.status === 'ABSENT').length;
    series.push({
      date: dateStr,
      label: formatShortDate(dateStr),
      present,
      late,
      absent,
      total: present + late + absent,
    });
  }

  const maxTotal = Math.max(4, students.length, ...series.map((d) => d.total));
  const vbWidth = 680;
  const vbHeight = 225;
  const padLeft = 36;
  const padRight = 14;
  const padTop = 14;
  const padBottom = 30;
  const plotW = vbWidth - padLeft - padRight;
  const plotH = vbHeight - padTop - padBottom;

  svg.setAttribute('viewBox', `0 0 ${vbWidth} ${vbHeight}`);
  svg.innerHTML = '';

  const ns = 'http://www.w3.org/2000/svg';
  const createSvg = (tag, attrs = {}) => {
    const el = document.createElementNS(ns, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    return el;
  };

  // Horizontal gridlines (4 steps)
  const steps = 4;
  for (let s = 0; s <= steps; s++) {
    const val = Math.round((maxTotal / steps) * s);
    const y = padTop + plotH - (s / steps) * plotH;

    svg.appendChild(
      createSvg('line', {
        x1: padLeft,
        y1: y,
        x2: vbWidth - padRight,
        y2: y,
        stroke: s === 0 ? '#CBD5E1' : '#E2E8F0',
        'stroke-width': 1,
      })
    );

    const text = createSvg('text', {
      x: padLeft - 8,
      y: y + 4,
      'text-anchor': 'end',
      fill: '#64748B',
      'font-size': '11',
      'font-family': 'JetBrains Mono, monospace',
    });
    text.textContent = String(val);
    svg.appendChild(text);
  }

  const colWidth = plotW / series.length;
  const barWidth = Math.min(34, Math.max(12, colWidth * 0.56));

  series.forEach((day, idx) => {
    const centerX = padLeft + idx * colWidth + colWidth / 2;
    const barX = centerX - barWidth / 2;
    let currentY = padTop + plotH;

    const segments = [
      { key: 'present', val: day.present, color: '#16A34A' },
      { key: 'late', val: day.late, color: '#D97706' },
      { key: 'absent', val: day.absent, color: '#DC2626' },
    ];

    segments.forEach((seg) => {
      if (seg.val <= 0) return;
      const segH = (seg.val / maxTotal) * plotH;
      currentY -= segH;
      svg.appendChild(
        createSvg('rect', {
          x: barX,
          y: currentY,
          width: barWidth,
          height: Math.max(2, segH),
          rx: 2,
          fill: seg.color,
        })
      );
    });

    // Empty baseline slot indicator when 0 records for that date
    if (day.total === 0) {
      svg.appendChild(
        createSvg('rect', {
          x: barX,
          y: padTop + plotH - 3,
          width: barWidth,
          height: 3,
          rx: 1.5,
          fill: '#E2E8F0',
        })
      );
    }

    // X-Axis label (skip alternate labels on 14-day view on narrow space)
    if (daysCount <= 7 || idx % 2 === 0 || idx === series.length - 1) {
      const label = createSvg('text', {
        x: centerX,
        y: vbHeight - 8,
        'text-anchor': 'middle',
        fill: '#475569',
        'font-size': '11',
        'font-family': 'JetBrains Mono, monospace',
      });
      label.textContent = day.label;
      svg.appendChild(label);
    }

    // Interactive hover column
    const hitRect = createSvg('rect', {
      x: padLeft + idx * colWidth,
      y: padTop,
      width: colWidth,
      height: plotH,
      fill: 'transparent',
      style: 'cursor: pointer;',
    });

    hitRect.addEventListener('mouseenter', () => {
      if (!tooltip) return;
      const wrapperRect = svg.parentElement.getBoundingClientRect();
      const svgRect = svg.getBoundingClientRect();
      const leftPx = ((centerX / vbWidth) * svgRect.width) + (svgRect.left - wrapperRect.left);

      tooltip.innerHTML = `
        <div style="font-weight:700; margin-bottom:2px;">${escapeHtml(formatReadableDate(day.date))}</div>
        <div>Present: ${day.present} · Late: ${day.late} · Absent: ${day.absent}</div>
      `;
      tooltip.style.left = `${leftPx}px`;
      tooltip.style.top = '0px';
      tooltip.classList.add('visible');
    });

    hitRect.addEventListener('mouseleave', () => {
      tooltip?.classList.remove('visible');
    });

    svg.appendChild(hitRect);
  });
}

function renderRecentActivity() {
  const students = getStudents();
  const studentMap = new Map(students.map((s) => [s.id, s]));
  const attendance = getAttendanceRecords()
    .filter((rec) => studentMap.has(rec.studentInternalId))
    .sort((a, b) => {
      const timeA = new Date(a.updatedAt || a.timestamp).getTime();
      const timeB = new Date(b.updatedAt || b.timestamp).getTime();
      return timeB - timeA;
    })
    .slice(0, 8);

  const tbody = document.getElementById('recentActivityBody');
  const tableWrap = document.getElementById('recentTableWrap');
  const emptyState = document.getElementById('recentEmptyState');

  if (!tbody || !tableWrap || !emptyState) return;

  if (attendance.length === 0) {
    tableWrap.hidden = true;
    emptyState.hidden = false;
    tbody.innerHTML = '';
    return;
  }

  tableWrap.hidden = false;
  emptyState.hidden = true;

  tbody.innerHTML = attendance
    .map((rec) => {
      const student = studentMap.get(rec.studentInternalId);
      const timeDisplay = formatTime(rec.updatedAt || rec.timestamp);
      return `
        <tr>
          <td class="cell-id">${escapeHtml(student.studentId)}</td>
          <td class="cell-name">${escapeHtml(student.fullName)}</td>
          <td class="cell-muted">${escapeHtml(student.course)} · ${escapeHtml(student.section)}</td>
          <td class="mono">${escapeHtml(formatReadableDate(rec.date))}</td>
          <td>${renderStatusTagHtml(rec.status)}</td>
          <td class="text-right mono cell-muted">${escapeHtml(timeDisplay)}</td>
        </tr>
      `;
    })
    .join('');
}

/* --------------------------------------------------------------------------
   Page 2: Student Management (students.html)
   -------------------------------------------------------------------------- */

function initStudentsPage() {
  let sortMode = 'name-asc'; // 'name-asc' | 'name-desc' | 'id-asc'

  const searchInput = document.getElementById('studentSearchInput');
  const courseFilter = document.getElementById('studentCourseFilter');
  const sortBtn = document.getElementById('studentSortBtn');
  const sortLabel = document.getElementById('studentSortLabel');

  const modal = document.getElementById('studentModal');
  const modalTitle = document.getElementById('studentModalTitle');
  const form = document.getElementById('studentForm');
  const editInternalIdInput = document.getElementById('editStudentInternalId');

  const inputStudentId = document.getElementById('inputStudentId');
  const inputFullName = document.getElementById('inputFullName');
  const inputCourse = document.getElementById('inputCourse');
  const inputYearLevel = document.getElementById('inputYearLevel');
  const inputSection = document.getElementById('inputSection');

  const clearErrors = () => {
    ['StudentId', 'FullName', 'Course', 'YearLevel', 'Section'].forEach((field) => {
      const errEl = document.getElementById(`err${field}`);
      const inpEl = document.getElementById(`input${field}`);
      if (errEl) errEl.textContent = '';
      inpEl?.classList.remove('error');
    });
  };

  const openModal = (student = null) => {
    clearErrors();
    if (student) {
      modalTitle.textContent = 'Edit Student Information';
      editInternalIdInput.value = student.id;
      inputStudentId.value = student.studentId;
      inputFullName.value = student.fullName;
      inputCourse.value = student.course;
      inputYearLevel.value = student.yearLevel;
      inputSection.value = student.section;
    } else {
      modalTitle.textContent = 'Add New Student';
      form.reset();
      editInternalIdInput.value = '';
    }
    modal.classList.add('open');
    inputStudentId.focus();
  };

  const closeModal = () => {
    modal.classList.remove('open');
    clearErrors();
  };

  document.getElementById('openAddStudentBtn')?.addEventListener('click', () => openModal());
  document.getElementById('emptyAddStudentBtn')?.addEventListener('click', () => openModal());
  document.getElementById('closeStudentModalBtn')?.addEventListener('click', closeModal);
  document.getElementById('cancelStudentModalBtn')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (event) => {
    if (event.target === modal) closeModal();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && modal?.classList.contains('open')) closeModal();
  });

  const populateCourseFilter = () => {
    const currentVal = courseFilter.value;
    const courses = Array.from(new Set(getStudents().map((s) => s.course))).sort((a, b) =>
      a.localeCompare(b)
    );
    courseFilter.innerHTML = '<option value="ALL">All Courses</option>';
    courses.forEach((course) => {
      const opt = document.createElement('option');
      opt.value = course;
      opt.textContent = course;
      courseFilter.appendChild(opt);
    });
    if (courses.includes(currentVal)) {
      courseFilter.value = currentVal;
    }
  };

  const renderTable = () => {
    const query = (searchInput.value || '').trim().toLowerCase();
    const selectedCourse = courseFilter.value;
    const allStudents = getStudents();

    let filtered = allStudents.filter((stu) => {
      const matchesCourse = selectedCourse === 'ALL' || stu.course === selectedCourse;
      const matchesQuery =
        !query ||
        stu.studentId.toLowerCase().includes(query) ||
        stu.fullName.toLowerCase().includes(query);
      return matchesCourse && matchesQuery;
    });

    filtered.sort((a, b) => {
      if (sortMode === 'name-asc') return a.fullName.localeCompare(b.fullName);
      if (sortMode === 'name-desc') return b.fullName.localeCompare(a.fullName);
      return a.studentId.localeCompare(b.studentId);
    });

    const countLabel = document.getElementById('studentCountLabel');
    if (countLabel) {
      countLabel.textContent = `${filtered.length} of ${allStudents.length} ${
        allStudents.length === 1 ? 'student' : 'students'
      }`;
    }

    const tbody = document.getElementById('studentsTableBody');
    const tableWrap = document.getElementById('studentsTableWrap');

    tableWrap.hidden = false;

    if (filtered.length === 0) {
      if (allStudents.length > 0) {
        tbody.innerHTML = `
          <tr class="empty-table-row">
            <td colspan="6">
              <div class="empty-state">
                <div class="empty-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                  </svg>
                </div>
                <div class="empty-title">No Matching Students</div>
                <p class="empty-desc">Try adjusting your search query or course filter.</p>
              </div>
            </td>
          </tr>
        `;
      } else {
        tbody.innerHTML = `
          <tr class="empty-table-row">
            <td colspan="6">
              <div class="empty-state">
                <div class="empty-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"></path>
                    <circle cx="9" cy="7" r="4"></circle>
                    <path d="M22 21v-2a4 4 0 0 0-3-3.87"></path>
                    <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
                  </svg>
                </div>
                <div class="empty-title">No Student Records Found</div>
                <p class="empty-desc">
                  There are currently no student records available. Please import a CSV file to add student information.
                </p>
                <a href="import.html" class="btn btn-primary btn-sm">Import CSV</a>
              </div>
            </td>
          </tr>
        `;
      }
      return;
    }

    tbody.innerHTML = filtered
      .map(
        (stu) => `
      <tr>
        <td class="cell-id">${escapeHtml(stu.studentId)}</td>
        <td class="cell-name">${escapeHtml(stu.fullName)}</td>
        <td>${escapeHtml(stu.course)}</td>
        <td>${escapeHtml(stu.yearLevel)}</td>
        <td>${escapeHtml(stu.section)}</td>
        <td>
          <div class="cell-actions">
            <button type="button" class="btn btn-secondary btn-sm" data-action="edit" data-id="${escapeHtml(stu.id)}">
              Edit
            </button>
            <button type="button" class="btn-icon danger" data-action="delete" data-id="${escapeHtml(stu.id)}" aria-label="Delete ${escapeHtml(stu.fullName)}">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </td>
      </tr>
    `
      )
      .join('');
  };

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    clearErrors();

    const editingId = editInternalIdInput.value.trim();
    const studentId = inputStudentId.value.trim();
    const fullName = inputFullName.value.trim();
    const course = inputCourse.value.trim();
    const yearLevel = inputYearLevel.value.trim();
    const section = inputSection.value.trim();

    let isValid = true;
    const setErr = (field, msg) => {
      isValid = false;
      const errEl = document.getElementById(`err${field}`);
      const inpEl = document.getElementById(`input${field}`);
      if (errEl) errEl.textContent = msg;
      inpEl?.classList.add('error');
    };

    const students = getStudents();

    if (!studentId) {
      setErr('StudentId', 'Student ID is required.');
    } else if (!/^[A-Za-z0-9-]+$/.test(studentId)) {
      setErr('StudentId', 'Use letters, numbers, or hyphens only.');
    } else {
      const duplicate = students.some(
        (s) => s.studentId.toLowerCase() === studentId.toLowerCase() && s.id !== editingId
      );
      if (duplicate) {
        setErr('StudentId', 'This Student ID is already registered.');
      }
    }

    if (!fullName || fullName.length < 2) {
      setErr('FullName', 'Enter the student full name (at least 2 characters).');
    }
    if (!course) {
      setErr('Course', 'Course is required.');
    }
    if (!yearLevel) {
      setErr('YearLevel', 'Select a year level.');
    }
    if (!section) {
      setErr('Section', 'Section is required.');
    }

    if (!isValid) {
      showToast('Please correct the highlighted student fields.', 'error');
      return;
    }

    if (editingId) {
      const updated = students.map((s) =>
        s.id === editingId ? { ...s, studentId, fullName, course, yearLevel, section } : s
      );
      saveStudents(updated);

      // Keep studentId synced on existing attendance records
      const attendance = getAttendanceRecords().map((rec) =>
        rec.studentInternalId === editingId ? { ...rec, studentId } : rec
      );
      saveAttendanceRecords(attendance);

      showToast(`Updated student record for ${fullName}.`, 'success');
    } else {
      const newStudent = {
        id: generateId('stu'),
        studentId,
        fullName,
        course,
        yearLevel,
        section,
        createdAt: getTodayISO(),
      };
      students.push(newStudent);
      saveStudents(students);
      showToast(`Added ${fullName} (${studentId}) to student roster.`, 'success');
    }

    closeModal();
    populateCourseFilter();
    renderTable();
  });

  document.getElementById('studentsTableBody')?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-action]');
    if (!btn) return;

    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const students = getStudents();
    const target = students.find((s) => s.id === id);
    if (!target) return;

    if (action === 'edit') {
      openModal(target);
      return;
    }

    if (action === 'delete') {
      const linkedCount = getAttendanceRecords().filter((r) => r.studentInternalId === id).length;
      const extraNote =
        linkedCount > 0
          ? ` This will also remove ${linkedCount} linked attendance ${
              linkedCount === 1 ? 'record' : 'records'
            }.`
          : '';
      openConfirmModal({
        title: 'Delete Student Record',
        message: `Remove ${target.fullName} (${target.studentId}) from the registry?${extraNote}`,
        confirmLabel: 'Delete Student',
        onConfirm: () => {
          saveStudents(getStudents().filter((s) => s.id !== id));
          saveAttendanceRecords(getAttendanceRecords().filter((r) => r.studentInternalId !== id));
          saveUndoStack(
            getUndoStack().filter(
              (u) =>
                u.newRecord?.studentInternalId !== id && u.previousRecord?.studentInternalId !== id
            )
          );
          populateCourseFilter();
          renderTable();
          showToast(`Deleted ${target.fullName} from students.`, 'success');
        },
      });
    }
  });

  sortBtn?.addEventListener('click', () => {
    if (sortMode === 'name-asc') {
      sortMode = 'name-desc';
      sortLabel.textContent = 'Sort: Z – A';
    } else if (sortMode === 'name-desc') {
      sortMode = 'id-asc';
      sortLabel.textContent = 'Sort: Student ID';
    } else {
      sortMode = 'name-asc';
      sortLabel.textContent = 'Sort: A – Z';
    }
    renderTable();
  });

  searchInput?.addEventListener('input', renderTable);
  courseFilter?.addEventListener('change', renderTable);

  populateCourseFilter();
  renderTable();
}

/* --------------------------------------------------------------------------
   Page 3: Attendance Management (attendance.html)
   -------------------------------------------------------------------------- */

function initAttendancePage() {
  const dateInput = document.getElementById('attendanceDateInput');
  const searchInput = document.getElementById('attendanceSearchInput');
  const filterGroup = document.getElementById('attendanceStatusFilter');
  const undoBtn = document.getElementById('undoLatestBtn');

  let selectedStatusFilter = 'ALL';
  const editingRowIds = new Set();

  dateInput.value = getTodayISO();

  const updateUndoButton = () => {
    const stack = getUndoStack();
    undoBtn.disabled = stack.length === 0;
  };

  const renderAttendanceRoll = () => {
    const selectedDate = dateInput.value || getTodayISO();
    const query = (searchInput.value || '').trim().toLowerCase();
    const students = getStudents().sort((a, b) => a.fullName.localeCompare(b.fullName));
    const attendance = getAttendanceRecords();

    const dateMap = new Map();
    attendance.forEach((rec) => {
      if (rec.date === selectedDate) {
        dateMap.set(rec.studentInternalId, rec);
      }
    });

    // Compute counts for selected date across all registered students
    let presentCount = 0;
    let absentCount = 0;
    let lateCount = 0;
    let unmarkedCount = 0;

    students.forEach((stu) => {
      const rec = dateMap.get(stu.id);
      if (!rec) unmarkedCount++;
      else if (rec.status === 'PRESENT') presentCount++;
      else if (rec.status === 'ABSENT') absentCount++;
      else if (rec.status === 'LATE') lateCount++;
    });

    document.getElementById(
      'attendanceInlineSummary'
    ).textContent = `${presentCount} present · ${absentCount} absent · ${lateCount} late · ${unmarkedCount} unmarked`;

    const filteredStudents = students.filter((stu) => {
      const rec = dateMap.get(stu.id);
      const status = rec ? rec.status : 'UNMARKED';
      const matchesStatus = selectedStatusFilter === 'ALL' || status === selectedStatusFilter;
      const matchesQuery =
        !query ||
        stu.studentId.toLowerCase().includes(query) ||
        stu.fullName.toLowerCase().includes(query);
      return matchesStatus && matchesQuery;
    });

    const tbody = document.getElementById('attendanceTableBody');
    const tableWrap = document.getElementById('attendanceTableWrap');
    const emptyState = document.getElementById('attendanceEmptyState');
    const emptyTitle = document.getElementById('attendanceEmptyTitle');
    const emptyDesc = document.getElementById('attendanceEmptyDesc');
    const emptyActionBtn = document.getElementById('attendanceEmptyActionBtn');

    if (filteredStudents.length === 0) {
      tableWrap.hidden = true;
      emptyState.hidden = false;
      tbody.innerHTML = '';
      if (students.length > 0) {
        emptyTitle.textContent = 'No matching students';
        emptyDesc.textContent = 'Adjust the search field or status filter to view students.';
        if (emptyActionBtn) emptyActionBtn.hidden = true;
      } else {
        emptyTitle.textContent = 'No student records found';
        emptyDesc.textContent = 'Import a CSV file of students before marking daily attendance.';
        if (emptyActionBtn) emptyActionBtn.hidden = false;
      }
      updateUndoButton();
      return;
    }

    tableWrap.hidden = false;
    emptyState.hidden = true;

    tbody.innerHTML = filteredStudents
      .map((stu) => {
        const rec = dateMap.get(stu.id);
        const isEditing = editingRowIds.has(stu.id);

        let statusCellHtml = renderStatusTagHtml('UNMARKED');
        if (rec) {
          const timeText = formatTime(rec.updatedAt || rec.timestamp);
          statusCellHtml = `
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              ${renderStatusTagHtml(rec.status)}
              <span class="mono cell-muted" style="font-size:12px;">${escapeHtml(timeText)}</span>
            </div>
          `;
        }

        let actionButtonsHtml = '';
        if (!rec || isEditing) {
          const activeStatus = rec?.status || '';
          actionButtonsHtml = `
            <div class="mark-group">
              <button type="button" class="mark-btn present ${activeStatus === 'PRESENT' ? 'active' : ''}" data-mark="PRESENT" data-id="${escapeHtml(stu.id)}">Present</button>
              <button type="button" class="mark-btn absent ${activeStatus === 'ABSENT' ? 'active' : ''}" data-mark="ABSENT" data-id="${escapeHtml(stu.id)}">Absent</button>
              <button type="button" class="mark-btn late ${activeStatus === 'LATE' ? 'active' : ''}" data-mark="LATE" data-id="${escapeHtml(stu.id)}">Late</button>
              ${
                isEditing
                  ? `<button type="button" class="btn btn-secondary btn-sm" data-edit-cancel="${escapeHtml(stu.id)}">Cancel</button>`
                  : ''
              }
            </div>
          `;
        } else {
          actionButtonsHtml = `
            <div class="cell-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-start="${escapeHtml(stu.id)}">
                Edit Record
              </button>
            </div>
          `;
        }

        return `
          <tr>
            <td class="cell-id">${escapeHtml(stu.studentId)}</td>
            <td class="cell-name">${escapeHtml(stu.fullName)}</td>
            <td class="cell-muted">${escapeHtml(stu.course)} · ${escapeHtml(stu.section)}</td>
            <td class="mono">${escapeHtml(formatReadableDate(selectedDate))}</td>
            <td>${statusCellHtml}</td>
            <td class="text-right">${actionButtonsHtml}</td>
          </tr>
        `;
      })
      .join('');

    updateUndoButton();
  };

  const recordAttendance = (studentInternalId, status) => {
    if (!VALID_STATUSES.includes(status)) return;
    const selectedDate = dateInput.value;
    if (!selectedDate) {
      showToast('Please select a valid attendance date.', 'error');
      return;
    }

    const students = getStudents();
    const student = students.find((s) => s.id === studentInternalId);
    if (!student) return;

    const attendance = getAttendanceRecords();
    const existingIndex = attendance.findIndex(
      (rec) => rec.studentInternalId === studentInternalId && rec.date === selectedDate
    );

    const undoStack = getUndoStack();

    if (existingIndex !== -1) {
      const existing = attendance[existingIndex];
      // Prevent duplicate attendance for the same student and date
      if (existing.status === status) {
        editingRowIds.delete(studentInternalId);
        renderAttendanceRoll();
        showToast(
          `Duplicate prevented: ${student.fullName} is already marked ${status} for ${formatReadableDate(
            selectedDate
          )}.`,
          'info'
        );
        return;
      }

      // Update existing record in place (never creates a duplicate row)
      const previousRecord = { ...existing };
      const updatedRecord = {
        ...existing,
        status,
        updatedAt: new Date().toISOString(),
      };
      attendance[existingIndex] = updatedRecord;
      saveAttendanceRecords(attendance);

      undoStack.push({
        type: 'update',
        previousRecord,
        newRecord: updatedRecord,
        studentName: student.fullName,
      });
      saveUndoStack(undoStack);

      editingRowIds.delete(studentInternalId);
      renderAttendanceRoll();
      showToast(
        `Updated attendance: ${student.fullName} changed to ${status} (${formatReadableDate(
          selectedDate
        )}).`,
        'success'
      );
      return;
    }

    // Create single record for (student, date)
    const newRecord = {
      id: generateId('att'),
      studentInternalId: student.id,
      studentId: student.studentId,
      date: selectedDate,
      status,
      timestamp: new Date().toISOString(),
    };
    attendance.push(newRecord);
    saveAttendanceRecords(attendance);

    undoStack.push({
      type: 'create',
      previousRecord: null,
      newRecord,
      studentName: student.fullName,
    });
    saveUndoStack(undoStack);

    editingRowIds.delete(studentInternalId);
    renderAttendanceRoll();
    showToast(
      `Saved automatically: ${student.fullName} marked ${status} for ${formatReadableDate(
        selectedDate
      )}.`,
      'success'
    );
  };

  document.getElementById('attendanceTableBody')?.addEventListener('click', (event) => {
    const markBtn = event.target.closest('button[data-mark]');
    if (markBtn) {
      recordAttendance(markBtn.dataset.id, markBtn.dataset.mark);
      return;
    }

    const editStartBtn = event.target.closest('button[data-edit-start]');
    if (editStartBtn) {
      editingRowIds.add(editStartBtn.dataset.editStart);
      renderAttendanceRoll();
      return;
    }

    const editCancelBtn = event.target.closest('button[data-edit-cancel]');
    if (editCancelBtn) {
      editingRowIds.delete(editCancelBtn.dataset.editCancel);
      renderAttendanceRoll();
    }
  });

  undoBtn?.addEventListener('click', () => {
    const stack = getUndoStack();
    if (stack.length === 0) return;

    const latest = stack.pop();
    let attendance = getAttendanceRecords();

    if (latest.type === 'create') {
      attendance = attendance.filter((rec) => rec.id !== latest.newRecord.id);
    } else if (latest.type === 'update' && latest.previousRecord) {
      const idx = attendance.findIndex((rec) => rec.id === latest.previousRecord.id);
      if (idx !== -1) {
        attendance[idx] = latest.previousRecord;
      } else {
        attendance.push(latest.previousRecord);
      }
    }

    saveAttendanceRecords(attendance);
    saveUndoStack(stack);
    editingRowIds.clear();
    renderAttendanceRoll();
    showToast(
      `Undid latest entry for ${latest.studentName || 'student'} (${formatReadableDate(
        latest.newRecord?.date || latest.previousRecord?.date
      )}).`,
      'info'
    );
  });

  dateInput?.addEventListener('change', () => {
    if (!dateInput.value) dateInput.value = getTodayISO();
    editingRowIds.clear();
    renderAttendanceRoll();
  });

  searchInput?.addEventListener('input', renderAttendanceRoll);

  filterGroup?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-status]');
    if (!btn) return;
    selectedStatusFilter = btn.dataset.status || 'ALL';
    filterGroup.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderAttendanceRoll();
  });

  renderAttendanceRoll();
}

/* --------------------------------------------------------------------------
   Page 4: Attendance Reports (reports.html)
   -------------------------------------------------------------------------- */

function initReportsPage() {
  const dateInput = document.getElementById('reportDateInput');
  const allDatesBtn = document.getElementById('reportAllDatesBtn');
  const searchInput = document.getElementById('reportSearchInput');
  const statusGroup = document.getElementById('reportStatusFilter');
  const exportCsvBtn = document.getElementById('exportCsvBtn');
  const printBtn = document.getElementById('printReportBtn');

  let selectedStatus = 'ALL';
  dateInput.value = getTodayISO();

  const getFilteredRows = () => {
    const dateFilter = dateInput.value;
    const query = (searchInput.value || '').trim().toLowerCase();
    const students = getStudents();
    const studentMap = new Map(students.map((s) => [s.id, s]));

    return getAttendanceRecords()
      .map((rec) => {
        const student = studentMap.get(rec.studentInternalId);
        if (!student) return null;
        return { rec, student };
      })
      .filter(Boolean)
      .filter(({ rec, student }) => {
        const matchesDate = !dateFilter || rec.date === dateFilter;
        const matchesStatus = selectedStatus === 'ALL' || rec.status === selectedStatus;
        const matchesQuery =
          !query ||
          student.studentId.toLowerCase().includes(query) ||
          student.fullName.toLowerCase().includes(query) ||
          student.course.toLowerCase().includes(query) ||
          student.section.toLowerCase().includes(query);
        return matchesDate && matchesStatus && matchesQuery;
      })
      .sort((a, b) => {
        if (a.rec.date !== b.rec.date) return b.rec.date.localeCompare(a.rec.date);
        return a.student.fullName.localeCompare(b.student.fullName);
      });
  };

  const renderReports = () => {
    const rows = getFilteredRows();
    const total = rows.length;
    const present = rows.filter((r) => r.rec.status === 'PRESENT').length;
    const absent = rows.filter((r) => r.rec.status === 'ABSENT').length;
    const late = rows.filter((r) => r.rec.status === 'LATE').length;

    document.getElementById('reportTotalRecords').textContent = String(total);
    document.getElementById('reportScopeMeta').textContent = dateInput.value
      ? `Date: ${formatReadableDate(dateInput.value)}`
      : 'Showing all recorded dates';

    document.getElementById('reportPresentCount').textContent = String(present);
    document.getElementById('reportPresentMeta').textContent = `${formatPercent(present, total)} of filtered`;

    document.getElementById('reportAbsentCount').textContent = String(absent);
    document.getElementById('reportAbsentMeta').textContent = `${formatPercent(absent, total)} of filtered`;

    document.getElementById('reportLateCount').textContent = String(late);
    document.getElementById('reportLateMeta').textContent = `${formatPercent(late, total)} of filtered`;

    allDatesBtn.classList.toggle('btn-primary', !dateInput.value);
    allDatesBtn.classList.toggle('btn-secondary', Boolean(dateInput.value));

    const tbody = document.getElementById('reportsTableBody');
    const tableWrap = document.getElementById('reportsTableWrap');
    const emptyState = document.getElementById('reportsEmptyState');

    if (rows.length === 0) {
      tableWrap.hidden = true;
      emptyState.hidden = false;
      tbody.innerHTML = '';
      return;
    }

    tableWrap.hidden = false;
    emptyState.hidden = true;

    tbody.innerHTML = rows
      .map(
        ({ rec, student }) => `
      <tr>
        <td class="mono">${escapeHtml(formatReadableDate(rec.date))}</td>
        <td class="cell-id">${escapeHtml(student.studentId)}</td>
        <td class="cell-name">${escapeHtml(student.fullName)}</td>
        <td class="cell-muted">${escapeHtml(student.course)} · ${escapeHtml(student.section)}</td>
        <td>${renderStatusTagHtml(rec.status)}</td>
        <td class="mono cell-muted">${escapeHtml(formatTime(rec.updatedAt || rec.timestamp))}</td>
        <td class="no-print">
          <div class="cell-actions">
            <button type="button" class="btn-icon danger" data-delete-rec="${escapeHtml(rec.id)}" aria-label="Delete attendance record for ${escapeHtml(student.fullName)}">
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <polyline points="3 6 5 6 21 6"></polyline>
                <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
              </svg>
            </button>
          </div>
        </td>
      </tr>
    `
      )
      .join('');
  };

  document.getElementById('reportsTableBody')?.addEventListener('click', (event) => {
    const delBtn = event.target.closest('button[data-delete-rec]');
    if (!delBtn) return;

    const recId = delBtn.dataset.deleteRec;
    const attendance = getAttendanceRecords();
    const target = attendance.find((r) => r.id === recId);
    if (!target) return;

    const student = getStudents().find((s) => s.id === target.studentInternalId);
    const label = student ? `${student.fullName} (${student.studentId})` : target.studentId;

    openConfirmModal({
      title: 'Delete Attendance Record',
      message: `Delete the ${target.status} attendance record for ${label} on ${formatReadableDate(
        target.date
      )}?`,
      confirmLabel: 'Delete Record',
      onConfirm: () => {
        saveAttendanceRecords(getAttendanceRecords().filter((r) => r.id !== recId));
        saveUndoStack(getUndoStack().filter((u) => u.newRecord?.id !== recId));
        renderReports();
        showToast(`Deleted attendance record for ${label}.`, 'success');
      },
    });
  });

  exportCsvBtn?.addEventListener('click', () => {
    const rows = getFilteredRows();
    if (rows.length === 0) {
      showToast('No attendance records available to export for the current filter.', 'error');
      return;
    }

    const csvEscape = (val) => {
      const str = String(val ?? '');
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'Date',
      'Student ID',
      'Full Name',
      'Course',
      'Year Level',
      'Section',
      'Status',
      'Recorded Time',
    ];

    const lines = [headers.join(',')];
    rows.forEach(({ rec, student }) => {
      lines.push(
        [
          csvEscape(rec.date),
          csvEscape(student.studentId),
          csvEscape(student.fullName),
          csvEscape(student.course),
          csvEscape(student.yearLevel),
          csvEscape(student.section),
          csvEscape(rec.status),
          csvEscape(formatTime(rec.updatedAt || rec.timestamp)),
        ].join(',')
      );
    });

    const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const suffix = dateInput.value || 'all-dates';
    link.href = url;
    link.download = `attendance-report-${suffix}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    showToast(`Exported ${rows.length} attendance ${rows.length === 1 ? 'record' : 'records'} to CSV.`, 'success');
  });

  printBtn?.addEventListener('click', () => {
    const printTitle = document.getElementById('printReportTitle');
    const printMeta = document.getElementById('printReportMeta');
    const scope = dateInput.value ? formatReadableDate(dateInput.value) : 'All Recorded Dates';
    const nowText = new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date());

    if (printTitle) printTitle.textContent = `Student Attendance Report — ${scope}`;
    if (printMeta) printMeta.textContent = `Filter Status: ${selectedStatus} · Printed: ${nowText}`;
    window.print();
  });

  dateInput?.addEventListener('change', renderReports);
  allDatesBtn?.addEventListener('click', () => {
    dateInput.value = '';
    renderReports();
  });
  searchInput?.addEventListener('input', renderReports);
  statusGroup?.addEventListener('click', (event) => {
    const btn = event.target.closest('button[data-status]');
    if (!btn) return;
    selectedStatus = btn.dataset.status || 'ALL';
    statusGroup.querySelectorAll('button').forEach((b) => {
      b.classList.toggle('active', b === btn);
    });
    renderReports();
  });

  renderReports();
}

/* --------------------------------------------------------------------------
   Page 5: Login (login.html)
   -------------------------------------------------------------------------- */

function initLoginPage() {
  const form = document.getElementById('loginForm');
  const usernameInput = document.getElementById('loginUsername');
  const passwordInput = document.getElementById('loginPassword');
  const toggleBtn = document.getElementById('togglePasswordBtn');
  const errorBox = document.getElementById('loginError');

  const showError = (msg) => {
    if (!errorBox) return;
    errorBox.textContent = msg;
    errorBox.classList.add('visible');
  };

  const clearError = () => {
    if (!errorBox) return;
    errorBox.textContent = '';
    errorBox.classList.remove('visible');
  };

  toggleBtn?.addEventListener('click', () => {
    const isPassword = passwordInput.type === 'password';
    passwordInput.type = isPassword ? 'text' : 'password';
    toggleBtn.textContent = isPassword ? 'Hide' : 'Show';
    toggleBtn.setAttribute('aria-pressed', String(isPassword));
    toggleBtn.setAttribute('aria-label', isPassword ? 'Hide password' : 'Show password');
    passwordInput.focus();
  });

  usernameInput?.addEventListener('input', clearError);
  passwordInput?.addEventListener('input', clearError);

  form?.addEventListener('submit', (event) => {
    event.preventDefault();
    clearError();

    const username = (usernameInput.value || '').trim();
    const password = passwordInput.value || '';

    if (!username || !password) {
      showError('Please enter both username and password.');
      return;
    }

    if (username !== DEMO_CREDENTIALS.username || password !== DEMO_CREDENTIALS.password) {
      showError('Invalid username or password. Please try again.');
      passwordInput.value = '';
      passwordInput.focus();
      return;
    }

    setSession(username);
    window.location.replace('index.html');
  });
}

/* --------------------------------------------------------------------------
   Page 6: Import CSV (import.html)
   -------------------------------------------------------------------------- */

function parseCsvText(rawText) {
  const text = String(rawText || '').replace(/^\uFEFF/, '');
  const rows = [];
  let currentRow = [];
  let currentCell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (inQuotes) {
      if (char === '"' && nextChar === '"') {
        currentCell += '"';
        i++;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        currentCell += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (char === '\r' && nextChar === '\n') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
      i++;
    } else if (char === '\n' || char === '\r') {
      currentRow.push(currentCell.trim());
      if (currentRow.some((cell) => cell !== '')) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentCell = '';
    } else {
      currentCell += char;
    }
  }

  if (currentCell !== '' || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((cell) => cell !== '')) {
      rows.push(currentRow);
    }
  }

  return rows;
}

function initImportPage() {
  const dropZone = document.getElementById('csvDropZone');
  const fileInput = document.getElementById('csvFileInput');
  const browseBtn = document.getElementById('browseCsvBtn');
  const selectedFileBar = document.getElementById('selectedFileBar');
  const selectedFileName = document.getElementById('selectedFileName');
  const selectedFileMeta = document.getElementById('selectedFileMeta');
  const clearFileBtn = document.getElementById('clearSelectedFileBtn');
  const previewCard = document.getElementById('csvPreviewCard');
  const previewSummaryText = document.getElementById('previewSummaryText');
  const previewBody = document.getElementById('csvPreviewBody');
  const importReadyCountText = document.getElementById('importReadyCountText');
  const importConfirmBtn = document.getElementById('importCsvConfirmBtn');
  const cancelImportBtn = document.getElementById('cancelCsvImportBtn');
  const downloadSampleBtn = document.getElementById('downloadSampleCsvBtn');

  let pendingValidRows = [];
  let currentFileLabel = '';

  const resetImportState = () => {
    pendingValidRows = [];
    currentFileLabel = '';
    if (fileInput) fileInput.value = '';
    if (selectedFileBar) selectedFileBar.hidden = true;
    if (previewCard) previewCard.hidden = true;
    if (previewBody) previewBody.innerHTML = '';
    if (importConfirmBtn) importConfirmBtn.disabled = true;
  };

  const renderValidationStatusTag = (row) => {
    if (row.valid) {
      return renderStatusTagHtml('PRESENT').replace('PRESENT', 'READY');
    }
    if (row.isDuplicate) {
      return renderStatusTagHtml('LATE').replace('LATE', escapeHtml(row.reason));
    }
    return renderStatusTagHtml('ABSENT').replace('ABSENT', escapeHtml(row.reason));
  };

  const handleCsvFile = (file) => {
    if (!file) return;

    const lowerName = (file.name || '').toLowerCase();
    const isCsvFile =
      lowerName.endsWith('.csv') || file.type === 'text/csv' || file.type === 'application/csv';

    if (!isCsvFile) {
      resetImportState();
      showToast('Invalid file type. Please select a valid .csv file.', 'error');
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      resetImportState();
      showToast('Unable to read the selected CSV file.', 'error');
    };

    reader.onload = () => {
      const parsedRows = parseCsvText(reader.result);
      if (parsedRows.length < 2) {
        resetImportState();
        showToast('The CSV file is empty or contains no student data rows.', 'error');
        return;
      }

      const headerRow = parsedRows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, ' '));
      const requiredCols = [
        { key: 'studentId', label: 'Student ID' },
        { key: 'fullName', label: 'Full Name' },
        { key: 'course', label: 'Course' },
        { key: 'yearLevel', label: 'Year Level' },
        { key: 'section', label: 'Section' },
      ];

      const colIndex = {};
      const missingCols = [];
      requiredCols.forEach((col) => {
        const idx = headerRow.indexOf(col.label.toLowerCase());
        if (idx === -1) {
          missingCols.push(col.label);
        } else {
          colIndex[col.key] = idx;
        }
      });

      if (missingCols.length > 0) {
        resetImportState();
        showToast(`Invalid CSV columns. Missing: ${missingCols.join(', ')}.`, 'error');
        return;
      }

      const existingIds = new Set(getStudents().map((s) => s.studentId.trim().toLowerCase()));
      const seenInFile = new Set();
      const previewItems = [];
      const validItems = [];

      for (let i = 1; i < parsedRows.length; i++) {
        const raw = parsedRows[i];
        const studentId = (raw[colIndex.studentId] || '').trim();
        const fullName = (raw[colIndex.fullName] || '').trim();
        const course = (raw[colIndex.course] || '').trim();
        const yearLevel = (raw[colIndex.yearLevel] || '').trim();
        const section = (raw[colIndex.section] || '').trim();

        let valid = true;
        let isDuplicate = false;
        let reason = 'Ready';

        if (!studentId) {
          valid = false;
          reason = 'Missing Student ID';
        } else if (!/^[A-Za-z0-9._-]+$/.test(studentId)) {
          valid = false;
          reason = 'Invalid Student ID';
        } else if (!fullName) {
          valid = false;
          reason = 'Missing Full Name';
        } else if (!course || !yearLevel || !section) {
          valid = false;
          reason = 'Missing Course/Year/Section';
        } else {
          const normalizedId = studentId.toLowerCase();
          if (existingIds.has(normalizedId) || seenInFile.has(normalizedId)) {
            valid = false;
            isDuplicate = true;
            reason = 'Duplicate Student ID';
          } else {
            seenInFile.add(normalizedId);
          }
        }

        const item = {
          rowNumber: i + 1,
          studentId,
          fullName,
          course,
          yearLevel,
          section,
          valid,
          isDuplicate,
          reason,
        };
        previewItems.push(item);
        if (valid) validItems.push(item);
      }

      pendingValidRows = validItems;
      currentFileLabel = file.name;

      selectedFileName.textContent = file.name;
      selectedFileMeta.textContent = `${previewItems.length} data ${
        previewItems.length === 1 ? 'row' : 'rows'
      } · ${(file.size / 1024).toFixed(1)} KB`;
      selectedFileBar.hidden = false;

      const skippedCount = previewItems.length - validItems.length;
      previewSummaryText.textContent = `${previewItems.length} rows parsed · ${validItems.length} ready · ${skippedCount} skipped`;
      importReadyCountText.textContent = `${validItems.length} valid ${
        validItems.length === 1 ? 'record' : 'records'
      } ready to import`;

      previewBody.innerHTML = previewItems
        .map(
          (row) => `
        <tr>
          <td class="mono cell-muted">${row.rowNumber}</td>
          <td class="cell-id">${escapeHtml(row.studentId || '—')}</td>
          <td class="cell-name">${escapeHtml(row.fullName || '—')}</td>
          <td>${escapeHtml(row.course || '—')}</td>
          <td>${escapeHtml(row.yearLevel || '—')}</td>
          <td>${escapeHtml(row.section || '—')}</td>
          <td>${renderValidationStatusTag(row)}</td>
        </tr>
      `
        )
        .join('');

      previewCard.hidden = false;
      importConfirmBtn.disabled = validItems.length === 0;

      if (validItems.length === 0) {
        showToast(
          'No valid student records found to import. Resolve missing fields or duplicate Student IDs.',
          'error'
        );
      } else {
        showToast(`Loaded preview for ${file.name}. Review and click Import Students.`, 'info');
      }
    };

    reader.readAsText(file, 'UTF-8');
  };

  browseBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    fileInput?.click();
  });

  dropZone?.addEventListener('click', () => {
    fileInput?.click();
  });

  dropZone?.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput?.click();
    }
  });

  dropZone?.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropZone.classList.add('drag-over');
  });

  dropZone?.addEventListener('dragleave', () => {
    dropZone.classList.remove('drag-over');
  });

  dropZone?.addEventListener('drop', (event) => {
    event.preventDefault();
    dropZone.classList.remove('drag-over');
    const file = event.dataTransfer?.files?.[0];
    handleCsvFile(file);
  });

  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    handleCsvFile(file);
  });

  clearFileBtn?.addEventListener('click', () => {
    resetImportState();
    showToast('Cleared selected CSV file.', 'info');
  });

  cancelImportBtn?.addEventListener('click', () => {
    resetImportState();
    showToast('CSV import cancelled.', 'info');
  });

  importConfirmBtn?.addEventListener('click', () => {
    if (pendingValidRows.length === 0) return;

    const countToImport = pendingValidRows.length;
    openConfirmModal({
      title: 'Confirm Student Import',
      message: `Import ${countToImport} valid student ${
        countToImport === 1 ? 'record' : 'records'
      } from "${currentFileLabel}" into the system?`,
      confirmLabel: 'Import Students',
      onConfirm: () => {
        const existingStudents = getStudents();
        const existingIds = new Set(existingStudents.map((s) => s.studentId.trim().toLowerCase()));
        const today = getTodayISO();
        let importedCount = 0;

        pendingValidRows.forEach((row) => {
          const normalized = row.studentId.toLowerCase();
          if (existingIds.has(normalized)) return;
          existingIds.add(normalized);
          existingStudents.push({
            id: generateId('stu'),
            studentId: row.studentId,
            fullName: row.fullName,
            course: row.course,
            yearLevel: row.yearLevel,
            section: row.section,
            createdAt: today,
          });
          importedCount++;
        });

        saveStudents(existingStudents);
        resetImportState();
        showToast(
          `Successfully imported ${importedCount} ${
            importedCount === 1 ? 'student' : 'students'
          }.`,
          'success'
        );
      },
    });
  });

  downloadSampleBtn?.addEventListener('click', () => {
    const sampleCsv = 'Student ID,Full Name,Course,Year Level,Section\r\n';

    const blob = new Blob([sampleCsv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'students-template.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast('Downloaded CSV column template.', 'info');
  });
}

function purgeLegacySampleDataIfPresent() {
  try {
    if (localStorage.getItem('sams_initialized') !== 'true') return;
    const legacyIds = new Set([
      'stu_1',
      'stu_2',
      'stu_3',
      'stu_4',
      'stu_5',
      'stu_6',
      'stu_7',
      'stu_8',
    ]);
    const filteredStudents = getStudents().filter((stu) => !legacyIds.has(stu.id));
    const filteredAttendance = getAttendanceRecords().filter(
      (rec) => !legacyIds.has(rec.studentInternalId)
    );
    const filteredUndo = getUndoStack().filter(
      (u) =>
        !legacyIds.has(u.newRecord?.studentInternalId) &&
        !legacyIds.has(u.previousRecord?.studentInternalId)
    );

    saveStudents(filteredStudents);
    saveAttendanceRecords(filteredAttendance);
    saveUndoStack(filteredUndo);
    localStorage.removeItem('sams_initialized');
  } catch {
    // ignore storage cleanup errors
  }
}

/* --------------------------------------------------------------------------
   Bootstrap
   -------------------------------------------------------------------------- */

document.addEventListener('DOMContentLoaded', () => {
  purgeLegacySampleDataIfPresent();
  if (!enforceAuthGuard()) return;

  const page = document.body.dataset.page;
  if (page === 'login') {
    initLoginPage();
    return;
  }

  initSharedChrome();
  initConfirmModal();

  if (page === 'dashboard') initDashboardPage();
  if (page === 'students') initStudentsPage();
  if (page === 'attendance') initAttendancePage();
  if (page === 'reports') initReportsPage();
  if (page === 'import') initImportPage();
});
