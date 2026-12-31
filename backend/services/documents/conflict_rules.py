"""Rules that decide whether two documents are comparable and what differs between them.

Pure functions over text and document metadata: no database, storage or LLM calls.
`ingestion_service` loads the documents and decides what to do with the result.
"""

import re
from functools import partial
from pathlib import PurePath

from backend.core.enums import DocumentCategory
from backend.models.document import (
    Document,
    document_categories,
    document_has_category,
    documents_share_category,
)
from backend.services.documents.document_conflict_service import SemanticConflictAssessment
from backend.utils.text import strip_diacritics
from backend.utils.vnd import DOCUMENT_UNIT_ALTERNATION, Profile, parse_vnd

_OPERATOR_TRANSLATIONS: dict[str, str | int | None] = {"≤": "<=", "≥": ">=", "≠": "!="}


def title_key(title: str | None) -> str:
    """Normalise a title while ignoring file format, version and period suffixes."""
    if not title:
        return ""
    normalised = strip_diacritics(PurePath(title).stem)
    normalised = re.sub(r"[^a-z0-9]+", " ", normalised)
    normalised = re.sub(
        r"\b(?:v|ver|version|phien\s+ban)\s*\d+(?:\s+\d+){0,2}\b",
        " ",
        normalised,
    )
    normalised = re.sub(r"\b(?:thang|dot|ky)\s+\d{1,4}(?:\s+20\d{2})?\b", " ", normalised)
    normalised = re.sub(r"\b(?:quy|q)\s*[1-4](?:\s+20\d{2})?\b", " ", normalised)
    return " ".join(normalised.split())


def content_key(text: str) -> str:
    """Collapse formatting differences before deciding whether content changed."""
    return " ".join(strip_diacritics(text.replace("\x00", "")).split())


def meaningful_content_key(text: str) -> str:
    """Ignore layout punctuation while retaining operators that can change meaning."""
    normalised = text.replace("\x00", "").translate(str.maketrans(_OPERATOR_TRANSLATIONS))
    normalised = strip_diacritics(normalised)
    normalised = re.sub(r"[^a-z0-9%<>=+!]+", " ", normalised)
    normalised = re.sub(r"\s*([%<>=+!])\s*", r"\1", normalised)
    return " ".join(normalised.split())


UNIT_CODE_RE = re.compile(
    r"\b(?:"
    r"(?=[A-Z0-9.-]*[A-Z])(?=[A-Z0-9.-]*\d)[A-Z0-9]+(?:[-.][A-Z0-9]+)+"
    r"|(?:[A-Z]{2,3}\d{1,4}|[A-Z]\d{2,4})"
    r")\b",
    re.IGNORECASE,
)
_NON_UNIT_CODE_RE = re.compile(
    r"^(?:DOT|THANG|NAM|QUY|PN|CSBH|VND|TANG|LOAI|STT|GIA|MA|CAN|KY|LAN)\d+$",
    re.IGNORECASE,
)
_PRICE_RE = re.compile(
    rf"(?<!\w)(\d{{1,3}}(?:[.,]\d{{3}}){{2,}}|\d+(?:[.,]\d+)?)\s*({DOCUMENT_UNIT_ALTERNATION})\b",
    re.IGNORECASE,
)
_COMPOUND_PRICE_RE = re.compile(
    r"(?<!\w)(?P<billions>\d+(?:[.,]\d+)?)\s*(?:tỷ|ty|billion)\s*"
    r"(?P<millions>\d+(?:[.,]\d+)?)\s*(?:triệu|trieu|tr|million)\b",
    re.IGNORECASE,
)
_BARE_GROUPED_VND_RE = re.compile(r"(?<!\w)(\d{1,3}(?:[.,]\d{3})+)(?!\w)")
_VND_TABLE_CONTEXT_RE = re.compile(
    r"(?:gia|don\s+gia).{0,40}\b(?:vnd|dong)\b|\b(?:vnd|dong)\b.{0,40}(?:gia|don\s+gia)",
    re.IGNORECASE,
)
_FACT_VALUE_RE = re.compile(
    r"(?P<date>\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b)"
    r"|(?P<percent>(?<!\w)\d+(?:[.,]\d+)?\s*(?:%|phan\s+tram))"
    r"|(?P<money>(?<!\w)(?:\d{1,3}(?:[.,]\d{3}){2,}|\d+(?:[.,]\d+)?)\s*"
    r"(?:ty|trieu|tr|million|billion|vnd|dong)\b)"
    r"|(?P<measure>(?<!\w)\d+(?:[.,]\d+)?\s*"
    r"(?:ngay|thang|nam|dot|ky|lan|m2|m²|can|suat)\b)",
    re.IGNORECASE,
)
_NORMALIZED_MONEY_RE = re.compile(
    r"(\d{1,3}(?:[.,]\d{3}){2,}|\d+(?:[.,]\d+)?)\s*"
    r"(ty|trieu|tr|million|billion|vnd|dong)",
    re.IGNORECASE,
)


_SCOPE_FIELDS = ("subdivision_names", "building_codes", "unit_types")


def _scope_values(document: Document, field: str) -> set[str]:
    return {key for value in (getattr(document, field) or []) if (key := _metadata_key(str(value)))}


def _metadata_key(value: str | None) -> str:
    if not value:
        return ""
    normalised = strip_diacritics(value)
    return " ".join(re.sub(r"[^a-z0-9+]+", " ", normalised).split())


def same_business_scope(left: Document, right: Document) -> bool:
    """Compare scope using location before the narrower unit-type hint.

    Subdivision and building are strong location boundaries: populated, disjoint values
    prove that two documents concern different places. A shared building, however, keeps
    the documents comparable even when their extracted unit-type lists differ; that
    difference can itself represent a price list adding or removing a product type.
    Missing metadata remains "unknown", not proof of separation.
    """
    if not documents_share_category(left, right):
        return False

    for field in ("subdivision_names", "building_codes"):
        left_values = _scope_values(left, field)
        right_values = _scope_values(right, field)
        if left_values and right_values and not left_values & right_values:
            return False

    shares_location = any(
        _scope_values(left, field) & _scope_values(right, field) for field in ("subdivision_names", "building_codes")
    )
    if shares_location:
        return True

    left_unit_types = _scope_values(left, "unit_types")
    right_unit_types = _scope_values(right, "unit_types")
    return not (left_unit_types and right_unit_types and not left_unit_types & right_unit_types)


_SEMANTIC_CATEGORY_GROUPS = (
    frozenset(
        {
            DocumentCategory.SALES_POLICY,
            DocumentCategory.PRICE_LIST,
            DocumentCategory.INVENTORY_SNAPSHOT,
            DocumentCategory.PAYMENT_SCHEDULE,
            DocumentCategory.PROMOTION,
            DocumentCategory.CONTRACT_TEMPLATE,
        }
    ),
    frozenset(
        {
            DocumentCategory.SUBDIVISION_INFO,
            DocumentCategory.BUILDING_INFO,
            DocumentCategory.FLOOR_PLAN,
            DocumentCategory.INVENTORY_SNAPSHOT,
        }
    ),
    frozenset(
        {
            DocumentCategory.LEGAL_DOCUMENT,
            DocumentCategory.CONTRACT_TEMPLATE,
            DocumentCategory.INTERNAL_GUIDE,
        }
    ),
)


def is_semantic_scope_candidate(left: Document, right: Document) -> bool:
    """Select pairs broadly enough for paraphrases, without comparing unrelated files."""

    if left.project_id and right.project_id and left.project_id != right.project_id:
        return False
    for field in ("subdivision_names", "building_codes"):
        left_values = _scope_values(left, field)
        right_values = _scope_values(right, field)
        if left_values and right_values and not left_values & right_values:
            return False

    same_identity = title_key(left.title) == title_key(right.title) or shares_legal_identity(left, right)
    if same_identity or shares_explicit_scope(left, right) or shared_conflict_fact_keys(left, right):
        return True
    left_categories = set(document_categories(left))
    right_categories = set(document_categories(right))
    global_and_project = bool(left.project_id) != bool(right.project_id)
    if global_and_project and left_categories & right_categories:
        return True
    if not left.project_id and not right.project_id:
        return bool(left_categories & right_categories) or any(
            left_categories & group and right_categories & group for group in _SEMANTIC_CATEGORY_GROUPS
        )
    if left_categories & right_categories:
        return True
    return any(left_categories & group and right_categories & group for group in _SEMANTIC_CATEGORY_GROUPS)


def shared_conflict_fact_keys(left: Document, right: Document) -> bool:
    def keys(document: Document) -> set[str]:
        result: set[str] = set()
        for fact in document.conflict_facts or []:
            if not isinstance(fact, dict):
                continue
            key = _metadata_key(str(fact.get("fact_key") or ""))
            if key:
                result.add(key)
        return result

    left_keys = keys(left)
    right_keys = keys(right)
    return bool(left_keys and right_keys and left_keys & right_keys)


def has_deterministic_conflict(
    current: Document,
    sibling: Document,
    *,
    current_text: str,
    sibling_text: str,
) -> bool:
    """Mirror decisive local signals so preparation does not spend an LLM call on them."""

    if current.project_id != sibling.project_id:
        return False
    if not same_business_scope(current, sibling):
        return False
    fact_differences = [
        *business_fact_differences(sibling_text, current_text),
        *textual_clause_differences(sibling_text, current_text),
    ]
    has_shared_price_scope = False
    price_differences: list[tuple[str, set[int], set[int]]] = []
    if document_has_category(current, DocumentCategory.PRICE_LIST) and document_has_category(
        sibling, DocumentCategory.PRICE_LIST
    ):
        old_price_facts = price_facts(sibling_text)
        new_price_facts = price_facts(current_text)
        price_differences = price_differences_from_facts(old_price_facts, new_price_facts)
        has_shared_price_scope = bool((old_price_facts.keys() & new_price_facts.keys()) - {"__DOCUMENT_PRICES__"})
    if not price_differences and not fact_differences:
        return False
    if current.project_id:
        return True
    same_identity = title_key(current.title) == title_key(sibling.title) or shares_legal_identity(current, sibling)
    return bool(
        same_identity
        or shares_explicit_scope(current, sibling)
        or has_content_scope_evidence(has_shared_price_scope, fact_differences)
    )


def shares_explicit_scope(left: Document, right: Document) -> bool:
    """True when both documents name at least one identical subdivision, building or unit type.

    The strict counterpart to `same_business_scope`, for documents carrying no project:
    there, "might overlap" would match everything, so real evidence is required.
    """
    return any(_scope_values(left, field) & _scope_values(right, field) for field in _SCOPE_FIELDS)


def shares_legal_identity(left: Document, right: Document) -> bool:
    """A legal document number is a stronger identity anchor than its upload title."""
    if not document_has_category(left, DocumentCategory.LEGAL_DOCUMENT) or not document_has_category(
        right, DocumentCategory.LEGAL_DOCUMENT
    ):
        return False
    left_number = _metadata_key(left.legal_document_number)
    right_number = _metadata_key(right.legal_document_number)
    return bool(left_number and right_number and left_number == right_number)


def business_fact_differences(
    old_text: str,
    new_text: str,
) -> list[tuple[str, set[str], set[str]]]:
    """Find shared policy clauses/table rows whose measurable values changed.

    The anchor is the normalised line with the measurable value replaced by a token.
    This deliberately requires the surrounding wording to agree; two unrelated numbers
    in the same project are not enough to raise a conflict.
    """
    old_facts = _business_facts(old_text)
    new_facts = _business_facts(new_text)
    return [
        (anchor, old_facts[anchor], new_facts[anchor])
        for anchor in sorted(old_facts.keys() & new_facts.keys())
        if old_facts[anchor] != new_facts[anchor]
    ]


_CLAUSE_POLARITY_RE = re.compile(r"\b(?:khong|chua|da)\b", re.IGNORECASE)
_NEGATIVE_CLAUSE_RE = re.compile(r"\b(?:khong|chua)\b", re.IGNORECASE)
_BUSINESS_CLAUSE_RE = re.compile(
    r"\b(?:khach|gia|vat|chiet\s+khau|thanh\s+toan|dat\s+coc|qua\s+tang|uu\s+dai|"
    r"ap\s+dung|ho\s+tro|lai\s+suat|ban\s+giao|so\s+huu|duoc|phai|bao\s+gom|gom)\b",
    re.IGNORECASE,
)


def textual_clause_differences(
    old_text: str,
    new_text: str,
) -> list[tuple[str, set[str], set[str]]]:
    """Detect affirmative/negative changes in otherwise identical business clauses."""
    old_facts = _textual_clause_facts(old_text)
    new_facts = _textual_clause_facts(new_text)
    return [
        (f"text:{anchor}", old_facts[anchor], new_facts[anchor])
        for anchor in sorted(old_facts.keys() & new_facts.keys())
        if old_facts[anchor] != new_facts[anchor]
    ]


def _textual_clause_facts(text: str) -> dict[str, set[str]]:
    facts: dict[str, set[str]] = {}
    for raw_line in text.splitlines():
        line = " ".join(strip_diacritics(raw_line).split())
        if not _BUSINESS_CLAUSE_RE.search(line):
            continue
        polarity = "negative" if _NEGATIVE_CLAUSE_RE.search(line) else "affirmative"
        anchor = _CLAUSE_POLARITY_RE.sub(" ", line)
        anchor = " ".join(re.sub(r"[^a-z0-9]+", " ", anchor).split())
        if len(anchor.split()) < 3:
            continue
        facts.setdefault(anchor, set()).add(polarity)
    return facts


def _business_facts(text: str) -> dict[str, set[str]]:
    facts: dict[str, set[str]] = {}
    for raw_line in text.splitlines():
        line = " ".join(strip_diacritics(raw_line).split())
        values: list[str] = []

        anchor = _FACT_VALUE_RE.sub(partial(_capture_fact_value, values=values), line)
        if not values:
            continue

        anchor = " ".join(re.sub(r"[^a-z0-9<>]+", " ", anchor).split())
        words = [word for word in anchor.split() if not word.startswith("<value")]
        if not words or len(" ".join(words)) < 3:
            continue
        for slot, value in enumerate(values):
            facts.setdefault(f"{anchor} [slot {slot}]", set()).add(value)
    return facts


def _capture_fact_value(match: re.Match[str], *, values: list[str]) -> str:
    """Capture a normalized fact value without closing over a loop-local list."""
    slot = len(values)
    values.append(_normalise_fact_value(match))
    return f" <value{slot}> "


def _normalise_fact_value(match: re.Match[str]) -> str:
    value = " ".join(match.group(0).lower().split())
    if match.lastgroup == "money":
        money = _NORMALIZED_MONEY_RE.fullmatch(value)
        if money:
            return f"{price_to_vnd(money.group(1), money.group(2)):,} VND"
    if match.lastgroup == "percent":
        number = re.search(r"\d+(?:[.,]\d+)?", value)
        if number:
            return f"{float(number.group(0).replace(',', '.')):g}%"
    if match.lastgroup == "date":
        parts = re.split(r"[/-]", value)
        if len(parts) == 3:
            year = int(parts[2])
            if year < 100:
                year += 2000
            return f"{int(parts[0]):02d}/{int(parts[1]):02d}/{year:04d}"
    return value.replace(",", ".")


def has_content_scope_evidence(
    has_shared_price_scope: bool,
    fact_differences: list[tuple[str, set[str], set[str]]],
) -> bool:
    return bool(fact_differences or has_shared_price_scope)


def price_facts(text: str) -> dict[str, set[int]]:
    """Extract unit/product identifiers and prices from table-like lines."""
    facts: dict[str, set[int]] = {}
    unkeyed: set[int] = set()
    vnd_table_context = _VND_TABLE_CONTEXT_RE.search(strip_diacritics(text)) is not None
    for line in text.splitlines():
        prices = _line_prices(line, vnd_table_context=vnd_table_context)
        prices.discard(0)
        if not prices:
            continue
        codes = set()
        for match in UNIT_CODE_RE.finditer(line):
            raw_code = match.group(0).upper()
            compact_code = re.sub(r"[^A-Z0-9]", "", raw_code)
            if _NON_UNIT_CODE_RE.fullmatch(compact_code):
                continue
            codes.add(re.sub(r"[-.]+", "-", raw_code))
        if codes:
            for code in codes:
                facts.setdefault(code, set()).update(prices)
        else:
            unkeyed.update(prices)
    if unkeyed:
        facts["__DOCUMENT_PRICES__"] = unkeyed
    return facts


def _line_prices(line: str, *, vnd_table_context: bool) -> set[int]:
    prices: set[int] = set()
    compound_spans: list[tuple[int, int]] = []
    for match in _COMPOUND_PRICE_RE.finditer(line):
        compound_spans.append(match.span())
        prices.add(price_to_vnd(match.group("billions"), "ty") + price_to_vnd(match.group("millions"), "trieu"))

    for match in _PRICE_RE.finditer(line):
        if any(start <= match.start() and match.end() <= end for start, end in compound_spans):
            continue
        prices.add(price_to_vnd(match.group(1), match.group(2)))

    if not prices and vnd_table_context:
        prices.update(price_to_vnd(match.group(1), "VND") for match in _BARE_GROUPED_VND_RE.finditer(line))
    return prices


def price_to_vnd(number: str, unit: str) -> int:
    """Thin adapter over the shared parser, kept so the regex loops above read unchanged.

    One deliberate behaviour change came with the move: this used to treat a *single*
    dot-group as thousands when the unit was triệu, so "1.500 trieu" parsed as 1.5 tỷ while
    every other parser in the codebase read it as 1.5 triệu. A single group is now a decimal
    under both profiles; only genuinely unambiguous grouping ("1.500.000") is thousands.

    Returns 0 for unparseable input, which `price_facts` discards along with any other
    falsy price rather than recording it as a fact.
    """
    return parse_vnd(number, unit, profile=Profile.DOCUMENT) or 0


def price_differences(
    old_text: str,
    new_text: str,
) -> list[tuple[str, set[int], set[int]]]:
    old_facts = price_facts(old_text)
    new_facts = price_facts(new_text)
    return price_differences_from_facts(old_facts, new_facts)


def price_differences_from_facts(
    old_facts: dict[str, set[int]],
    new_facts: dict[str, set[int]],
) -> list[tuple[str, set[int], set[int]]]:
    return [
        (key, old_facts.get(key, set()), new_facts.get(key, set()))
        for key in sorted(old_facts.keys() | new_facts.keys())
        if old_facts.get(key, set()) != new_facts.get(key, set())
    ]


def rule_evidence_payload(
    price_differences: list[tuple[str, set[int], set[int]]],
    fact_differences: list[tuple[str, set[str], set[str]]],
) -> dict[str, object]:
    return {
        "schema_version": 1,
        "rule": {
            "price_differences": [
                {"fact_key": key, "document_a": sorted(old), "document_b": sorted(new)}
                for key, old, new in price_differences[:20]
            ],
            "fact_differences": [
                {"fact_key": key, "document_a": sorted(old), "document_b": sorted(new)}
                for key, old, new in fact_differences[:20]
            ],
        },
    }


def semantic_evidence_payload(assessment: SemanticConflictAssessment) -> dict[str, object]:
    return {
        "schema_version": 1,
        "semantic": assessment.model_dump(mode="json"),
    }


def format_price_differences(
    differences: list[tuple[str, set[int], set[int]]],
) -> str:
    if not differences:
        return ""
    samples = []
    for key, old_prices, new_prices in differences[:5]:
        label = "toàn bảng" if key == "__DOCUMENT_PRICES__" else key
        old_value = "/".join(f"{value:,}" for value in sorted(old_prices))
        new_value = "/".join(f"{value:,}" for value in sorted(new_prices))
        samples.append(f" {label}: {old_value} → {new_value} VNĐ")
    return " Các mức giá thay đổi:" + ";".join(samples) + "."


def format_fact_differences(
    differences: list[tuple[str, set[str], set[str]]],
) -> str:
    if not differences:
        return ""
    samples = []
    for anchor, old_values, new_values in differences[:5]:
        label = re.sub(r"<value\d+>", "…", anchor)[:100]
        old_value = "/".join(sorted(old_values))
        new_value = "/".join(sorted(new_values))
        samples.append(f" {label}: {old_value} → {new_value}")
    return " Các điều khoản thay đổi:" + ";".join(samples) + "."
