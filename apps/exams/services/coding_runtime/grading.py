"""coding_runtime paketi — grading."""

from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

from apps.exams.models import CodingSubmission, CodingTestCase

from ._shared import (
    ExecutionResult,
    normalize_output,
)
from .files import (
    normalize_files,
)


def _facade_execute_code():
    """`execute_code`-u paket fasadından götür — testlər onu
    patch("...coding_runtime.execute_code") ilə əvəz edir (bölgüdən sonra patch
    fasada dəyir, ona görə call-time həll edirik)."""
    from apps.exams.services import coding_runtime as _facade

    return _facade.execute_code


def run_visible_code(*, coding_question, selected_language, files, stdin=""):
    execute_code = _facade_execute_code()
    if not coding_question.enable_code_execution:
        return {
            "status": CodingSubmission.STATUS_EXECUTION_DISABLED,
            "output": "",
            "error": "Code execution is disabled for this exam.",
            "test_results": [],
            "score": None,
            "execution_time_ms": None,
            "memory_usage_kb": None,
        }

    files = normalize_files(files, coding_question=coding_question)
    if str(stdin or ""):
        result = execute_code(
            language=selected_language,
            files=files,
            stdin=stdin,
            time_limit_seconds=coding_question.time_limit_seconds,
            memory_limit_mb=coding_question.memory_limit_mb,
        )
        return {
            "status": result.status,
            "output": result.output,
            "error": result.error,
            "test_results": [],
            "score": None,
            "execution_time_ms": result.execution_time_ms,
            "memory_usage_kb": result.memory_usage_kb,
        }

    visible_cases = list(coding_question.test_cases.filter(visibility=CodingTestCase.VISIBILITY_VISIBLE))
    if not visible_cases:
        result = execute_code(
            language=selected_language,
            files=files,
            stdin=stdin,
            time_limit_seconds=coding_question.time_limit_seconds,
            memory_limit_mb=coding_question.memory_limit_mb,
        )
        return {
            "status": result.status,
            "output": result.output,
            "error": result.error,
            "test_results": [],
            "score": None,
            "execution_time_ms": result.execution_time_ms,
            "memory_usage_kb": result.memory_usage_kb,
        }

    return grade_files_against_tests(
        coding_question=coding_question, selected_language=selected_language, files=files, include_hidden=False
    )


def _executions(execute_code, test_cases, *, parallel, **kwargs):
    """Test keyslərinin icrası. ``parallel > 1`` (yalnız Celery qiymətləndirməsi): bir neçəsi eyni anda — HTTP
    gözləməsidir, DB yoxdur; Piston-a ümumi yük yenə ``coding_runner_gate``-dədir. Ardıcıl rejim tənbəldir
    (``break``-dən sonrakı keyslər icra olunmur)."""

    def run(test_case):
        return execute_code(stdin=test_case.input_data, **kwargs)

    if parallel <= 1 or len(test_cases) <= 1:
        return (run(test_case) for test_case in test_cases)
    with ThreadPoolExecutor(max_workers=min(parallel, len(test_cases))) as pool:
        return list(pool.map(run, test_cases))


def grade_files_against_tests(*, coding_question, selected_language, files, include_hidden, parallel=1):
    execute_code = _facade_execute_code()
    if not coding_question.enable_code_execution:
        return {
            "status": CodingSubmission.STATUS_EXECUTION_DISABLED,
            "output": "",
            "error": "Code execution is disabled for this exam.",
            "test_results": [],
            "score": None,
            "execution_time_ms": None,
            "memory_usage_kb": None,
        }

    files = normalize_files(files, coding_question=coding_question)
    test_cases = list(
        coding_question.test_cases.all()
        if include_hidden
        else coding_question.test_cases.filter(visibility=CodingTestCase.VISIBILITY_VISIBLE)
    )
    if not test_cases:
        return run_visible_code(coding_question=coding_question, selected_language=selected_language, files=files)

    results = []
    total_score = Decimal("0")
    last_result = ExecutionResult(status=CodingSubmission.STATUS_SUCCESS)
    # Təhlükəsizlik auditi 2026-10-05: ümumi ``output``/``error`` YALNIZ görünən testin
    # icrasından — son icra gizli test ola bilər və tələbə kodu onun girişini çap edirdi.
    last_visible = ExecutionResult(status=CodingSubmission.STATUS_SUCCESS)
    executions = _executions(
        execute_code,
        test_cases,
        parallel=parallel,
        language=selected_language,
        files=files,
        time_limit_seconds=coding_question.time_limit_seconds,
        memory_limit_mb=coding_question.memory_limit_mb,
    )
    for test_case, execution in zip(test_cases, executions):
        last_result = execution
        if test_case.visibility == CodingTestCase.VISIBILITY_VISIBLE:
            last_visible = execution
        passed = execution.status == CodingSubmission.STATUS_SUCCESS and normalize_output(
            execution.output
        ) == normalize_output(test_case.expected_output)
        if passed:
            total_score += Decimal(test_case.point_value)
        results.append(
            {
                "id": test_case.id,
                "visibility": test_case.visibility,
                "input": test_case.input_data if test_case.visibility == CodingTestCase.VISIBILITY_VISIBLE else "",
                "expected": (
                    test_case.expected_output if test_case.visibility == CodingTestCase.VISIBILITY_VISIBLE else ""
                ),
                "actual": execution.output if test_case.visibility == CodingTestCase.VISIBILITY_VISIBLE else "",
                "status": execution.status,
                "passed": passed,
                "points": test_case.point_value,
                "error": execution.error if test_case.visibility == CodingTestCase.VISIBILITY_VISIBLE else "",
                "execution_time_ms": execution.execution_time_ms,
            }
        )
        # 2026-12-20 (QA): yekun qiymətləndirmədə bir testin vaxtı bitəndə qalanları da sayılır — əvvəl sonrakı
        # testlərin balı itirdi (nəticə testlərin sırasından asılı idi). «İşlət»də isə ilk vaxt aşımı kifayətdir.
        if execution.status == CodingSubmission.STATUS_SANDBOX_UNAVAILABLE or (
            execution.status == CodingSubmission.STATUS_TIMEOUT and not include_hidden
        ):
            break

    final_status = CodingSubmission.STATUS_SUCCESS if all(item["passed"] for item in results) else last_result.status
    if any(not item["passed"] for item in results) and final_status == CodingSubmission.STATUS_SUCCESS:
        final_status = CodingSubmission.STATUS_RUNTIME_ERROR

    return {
        "status": final_status,
        "output": last_visible.output,
        "error": last_visible.error,
        "test_results": results,
        "score": total_score,
        "execution_time_ms": last_result.execution_time_ms,
        "memory_usage_kb": last_result.memory_usage_kb,
    }
