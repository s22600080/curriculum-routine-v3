/* Phase H — 12장(17개 항목) 검증 시나리오 자동 실행 스크립트.
   브라우저 콘솔 또는 자동화에서 실행: eval(fetch('verify_h.js').then(r=>r.text())).then(...) */
(function () {
  var out = {};
  function T(name, fn) {
    try { out[name] = fn(); }
    catch (e) { out[name] = { error: String((e && e.stack) || e) }; }
  }
  function A() {
    S = freshState();
    UI.selSlot = null; UI.selSlots = []; UI.selectMode = false;
    UI.calDay = todayKey(); UI.mobTab = "today";
    try { closeModal(); } catch (e) {}
    render();
  }
  function mk(purpose) { return addCourse("검증과정", purpose || "개념 이해"); }
  function triCount() { return S.slots.filter(function (s) { return s.status === "PENDING_TRIAGE"; }).length; }

  T("01_완료슬롯보호", function () {
    A(); var c = mk(); var u = addUnit(c, "단위1");
    var s = addSlot(u, todayKey(), 30, "STUDY");
    completeSlot(s.id, "NORMAL", "DEFAULT", 25);
    var moved = moveSlot(s.id, addDays(todayKey(), 1));
    setActual(s, 20);
    UI.selSlot = s.id; show("schedule");
    var dd = document.querySelector("#d-day");
    var del = document.querySelector("#d-del");
    return {
      moveBlocked: moved === false, status: s.status, act: s.act,
      edits: s.edits, dayDisabled: dd ? dd.disabled : "no-detail",
      deleteDisabled: del ? del.disabled : "no-delete"
    };
  });

  T("02_직접시각보호", function () {
    A(); var c = mk(); var u1 = addUnit(c, "U1"), u2 = addUnit(c, "U2");
    var s = addSlot(u2, todayKey(), 30, "STUDY", 570, true);
    S.rhythm = "MORNING"; recalcRhythm();
    var sat = weekDays(todayKey())[5];
    addSlot(u1, sat, 90, "STUDY");
    makeProposal("토요일 일정을 줄여줘");
    var p = S.props[0];
    return {
      st: s.st, manualTime: s.manualTime, still570: s.st === 570,
      inProposal: p.items.some(function (it) { return it.id === s.id; }),
      proposalCount: p.items.length
    };
  });

  T("03_고정슬롯제외", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); var sat = weekDays(todayKey())[5];
    var locked = addSlot(u, sat, 30, "STUDY"); locked.lock = true;
    var a = addSlot(u, sat, 90, "STUDY"), b = addSlot(u, sat, 60, "STUDY");
    makeProposal("토요일 일정을 줄여줘");
    var ids = S.props[0].items.map(function (it) { return it.id; });
    return {
      overSat: overCap(sat), lockedInProposal: ids.indexOf(locked.id) >= 0,
      movableInProposal: ids.indexOf(a.id) >= 0 || ids.indexOf(b.id) >= 0,
      count: ids.length
    };
  });

  T("04_상한경고_가볍게30분", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); var day = addDays(todayKey(), 2);
    addSlot(u, day, 90, "STUDY"); addSlot(u, day, 60, "STUDY");
    var overN = overCap(day);
    UI.calDay = day; show("schedule");
    var marked = document.querySelectorAll(".daycell.over").length > 0;
    var capBefore = cap(); S.mode = "LOW"; var capLow = cap();
    return { overN: overN, markedInCalendar: marked, capBefore: capBefore, capLow: capLow };
  });

  T("05_서비스날짜경계", function () {
    return {
      at0359: dateKey(serviceDate(new Date(2026, 10, 30, 3, 59))),
      at0400: dateKey(serviceDate(new Date(2026, 10, 30, 4, 0)))
    };
  });

  T("06_롤오버와정리대기", function () {
    A(); var c = mk(); var u = addUnit(c, "U");
    for (var i = 0; i < 6; i++) addSlot(u, addDays(todayKey(), -5), 30, "STUDY");
    S.lastDay = addDays(todayKey(), -4);
    var moved = rollover();
    // 별도 시나리오: 1일 쉰 경우에는 재배치 없이 정리 대기로만 전환
    A(); var c2 = mk(); var u2 = addUnit(c2, "U");
    for (var j = 0; j < 2; j++) addSlot(u2, addDays(todayKey(), -2), 30, "STUDY");
    S.lastDay = addDays(todayKey(), -1);
    rollover();
    var tri = S.slots.filter(function (s) { return s.status === "PENDING_TRIAGE"; });
    tri.forEach(function (s) { s.trAt = addDays(todayKey(), -2); });
    var expired = expireTriage();
    return {
      movedAfter3Days: moved, triageAfter1Day: tri.length, expired: expired,
      missed: S.arch.filter(function (x) { return x.outcome === "MISSED"; }).length
    };
  });

  T("07_목적별복습과난이도", function () {
    function gen(purpose, df) {
      A(); var c = mk(purpose); var u = addUnit(c, "U");
      var s = addSlot(u, todayKey(), 30, "STUDY");
      completeSlot(s.id, df, "USER");
      return slotsOf(u).filter(function (x) { return x.type === "REVIEW"; }).length;
    }
    return {
      conceptNormal: gen("개념 이해", "NORMAL"),
      conceptEasy: gen("개념 이해", "EASY"),
      conceptHard: gen("개념 이해", "HARD"),
      examNormal: gen("시험 대비", "NORMAL")
    };
  });

  T("08_퀴즈6대4와60미만", function () {
    A(); var c = mk(); var u = addUnit(c, "U");
    S.know[u] = { u: 50, c: 50, d: null, tested: false };
    submitQuiz(u, { selfCheck: false, items: [{ scores: [80, 80, 80] }, { scores: [80, 80, 80] }, { scores: [80, 80, 80] }] }, [0, 0, 0]);
    var high = { u: S.know[u].u, c: S.know[u].c, tested: S.know[u].tested };
    S.know[u] = { u: 40, c: 40, d: null, tested: false };
    submitQuiz(u, { selfCheck: true, items: [{ scores: [50, 20, 10] }, { scores: [50, 20, 10] }, { scores: [50, 20, 10] }] }, [0, 0, 0]);
    return {
      high: high,
      low: {
        u: S.know[u].u, c: S.know[u].c, tested: S.know[u].tested,
        wrong: S.wrongs.some(function (w) { return w.seg === u && w.text.indexOf("50점") >= 0; }),
        review: slotsOf(u).some(function (s) { return s.type === "REVIEW"; })
      }
    };
  });

  T("09_선행경고는막지않음", function () {
    A(); var c = mk(); var u1 = addUnit(c, "선행"), u2 = addUnit(c, "후행");
    S.know[u1] = { u: 40, c: 40, d: todayKey(), tested: true };
    var s = addSlot(u2, todayKey(), 30, "STUDY");
    UI.selSlot = s.id; show("schedule");
    var warn = document.querySelector("#sched-detail .pill.warn");
    var hasWarn = !!warn && warn.textContent.indexOf("선행 개념 확인") >= 0;
    var moved = moveSlot(s.id, addDays(todayKey(), 1));
    return { warning: hasWarn, text: warn ? warn.textContent.slice(0, 60) : "", notBlocked: moved === true };
  });

  T("10_여유시간막기미리보기원장", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); var s = addSlot(u, todayKey(), 30, "STUDY");
    S.save = 0; blockWait(s);
    var blocked = !document.getElementById("modal").classList.contains("open");
    S.save = 100; blockWait(s);
    var hasPreview = !!document.querySelector("#pv-yes");
    if (hasPreview) document.querySelector("#pv-yes").click();
    S.save = 0; restDay();
    var restBlocked = !document.getElementById("modal").classList.contains("open");
    return {
      blockedWhenLow: blocked, previewShown: hasPreview,
      ledger: S.led.some(function (x) { return x.t === "막기"; }),
      balanceAfter: S.save, restBlockedWhenLow: restBlocked
    };
  });

  T("11_제안만료와되돌리기", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); var sat = weekDays(todayKey())[5];
    var s = addSlot(u, sat, 60, "STUDY"), s2 = addSlot(u, sat, 90, "STUDY");
    var p = makeProposal("토요일 일정을 줄여줘");
    s.day = addDays(todayKey(), 1);
    checkProps();
    var expired = p.status;
    var busy = addDays(todayKey(), 3);
    addSlot(u, busy, 80, "STUDY"); addSlot(u, busy, 50, "STUDY");
    var p2 = makeProposal("상한 초과 정리");
    p2.items.forEach(function (it) { it.checked = true; });
    var applied = applyProposal(p2.id);
    var it = p2.items[0];
    var afterDay = it ? slotById(it.id).day : null;
    undoProposal();
    var undoneDay = it ? slotById(it.id).day : null;
    return {
      expired: expired, applied: applied, movedTo: afterDay, restored: undoneDay === (it && it.from),
      itemCount: p2.items.length
    };
  });

  T("12_재생목록HTTPS승인", function () {
    A(); var c = mk();
    show("curriculum");
    document.querySelector("#pl-course").value = c.id;
    document.querySelector("#pl-unit").value = "강의";
    document.querySelector("#pl-min").value = "20";
    document.querySelector("#pl-count").value = "2";
    document.querySelector("#pl-urls").value = "https://a.example/1\nhttp://b.example/2\nhttps://c.example/3";
    document.querySelector("#pl-preview").click();
    var html = document.querySelector("#pl-out").innerHTML;
    var enabled = !document.querySelector("#pl-approve").disabled;
    var before = S.curs[0].segs.length;
    if (enabled) document.querySelector("#pl-approve").click();
    return {
      excludesHttp: html.indexOf("http://b.example") < 0,
      httpsCountShown: html.indexOf("HTTPS 2개") >= 0,
      approveEnabled: enabled, before: before, after: S.curs[0].segs.length,
      storedHttp: JSON.stringify(S.res).indexOf("http://b.example") >= 0
    };
  });

  T("13_AI없이동작", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); addSlot(u, todayKey(), 30, "STUDY");
    openQuiz(u);
    var quiz = document.querySelectorAll("#quiz-form input[type=radio]").length;
    closeModal();
    openCoach();
    var coach = document.querySelector("#modalbox").textContent.indexOf("규칙 기반") >= 0;
    closeModal();
    var p = makeProposal("");
    return { ai: RT.ai, quizFallback: quiz > 0, coachFallback: coach, proposalWorks: !!p };
  });

  T("14_백업과가져오기", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); addSlot(u, todayKey(), 30, "STUDY");
    var snap = JSON.stringify(snapAll());
    backup();
    var hasBackup = !!localStorage.getItem("cr1_bk");
    show("settings");
    document.querySelector("#set-import").click();
    document.querySelector("#imp-text").value = "{bad json";
    document.querySelector("#imp-go").click();
    var unchanged = JSON.stringify(snapAll()) === snap;
    var msg = document.getElementById("toast") ? document.getElementById("toast").textContent : "";
    closeModal();
    return { backupCreated: hasBackup, invalidRejected: unchanged, message: msg.slice(0, 60) };
  });

  T("15_완료기록삭제차단", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); var s = addSlot(u, todayKey(), 30, "STUDY");
    completeSlot(s.id, "NORMAL", "USER");
    var courseBlocked = canDeleteCourse(c) === false && deleteCourse(c.id) === false;
    var unitBlocked = deleteUnit(c, u) === false;
    return { courseBlocked: courseBlocked, unitBlocked: unitBlocked, preserved: S.curs.length === 1 && S.curs[0].segs.length === 1 };
  });

  T("16_모바일과테마", function () {
    A(); setDevice("mobile"); render();
    var noScroll = document.documentElement.scrollWidth <= window.innerWidth + 1;
    var before = getComputedStyle(document.body).color;
    document.getElementById("theme").click();
    var after = getComputedStyle(document.body).color;
    setDevice("web"); render();
    return { noHorizontalScroll: noScroll, themeChanged: before !== after, before: before, after: after };
  });

  T("17_XSS이니셔라이제이션", function () {
    A(); var c = mk(); show("curriculum");
    var inp = document.querySelector('[data-cname="' + c.id + '"]');
    inp.value = '<img src=x onerror="window.__xss=1">';
    inp.dispatchEvent(new Event("change"));
    return {
      imgCount: document.querySelectorAll("img").length,
      executed: typeof window.__xss !== "undefined",
      escaped: document.body.innerText.indexOf("<img src=x") >= 0
    };
  });

  T("18_타이머실제분기록", function () {
    A(); var c = mk(); var u = addUnit(c, "U"); var s = addSlot(u, todayKey(), 30, "STUDY");
    startTimer(s.id);
    TIMER.acc = 5 * 60000; TIMER.running = false; TIMER.startedAt = Date.now();
    stopTimer();
    return { act: s.act, cleared: TIMER === null };
  });

  T("19_검증버튼", function () {
    A(); var c = mk(); var u = addUnit(c, "U");
    addSlot(u, addDays(todayKey(), -1), 30, "STUDY");
    show("today");
    document.querySelector("#verify-0400").click();
    var t1 = triCount();
    S.slots.filter(function (s) { return s.status === "PENDING_TRIAGE"; }).forEach(function (s) { s.trAt = addDays(todayKey(), -2); });
    document.querySelector("#verify-48").click();
    return { after0400: t1, after48: triCount(), archived: S.arch.filter(function (x) { return x.outcome === "MISSED"; }).length };
  });

  return out;
})();
