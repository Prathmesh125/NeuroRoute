"""Authentic multi-category benchmark test suite for objective comparative evaluation."""

from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional


@dataclass
class BenchmarkTestCase:
    """Represents a standardized benchmark prompt with objective ground truth."""
    id: str
    category: str  # FACTUAL, MATHEMATICAL, CODE, CSV_ANALYSIS, DOCUMENT_RAG, MULTI_STEP_REASONING
    prompt: str
    expected_type: str  # NUMERICAL, CODE_UNIT_TEST, REFERENCE_TEXT, TABULAR_STATS, CITATION_FACT
    ground_truth: Any
    attachments: Optional[List[Dict[str, Any]]] = None
    tolerance: float = 0.001  # ±0.1% tolerance for numeric checks
    code_test_assertion: Optional[str] = None
    rubric: Optional[Dict[str, Any]] = None


# Benchmark Dataset containing authentic test cases across all 6 core categories
BENCHMARK_DATASET: List[BenchmarkTestCase] = [
    # --------------------------------------------------------------------------
    # 1. Simple Factual Questions (Level 1)
    # --------------------------------------------------------------------------
    BenchmarkTestCase(
        id="fact-01",
        category="FACTUAL",
        prompt="What is the capital city of Japan?",
        expected_type="REFERENCE_TEXT",
        ground_truth="Tokyo",
        rubric={"key_entities": ["Tokyo", "Japan"]},
    ),
    BenchmarkTestCase(
        id="fact-02",
        category="FACTUAL",
        prompt="Who created the Python programming language?",
        expected_type="REFERENCE_TEXT",
        ground_truth="Guido van Rossum",
        rubric={"key_entities": ["Guido van Rossum", "Guido"]},
    ),

    # --------------------------------------------------------------------------
    # 2. Mathematical Problems (Level 2)
    # --------------------------------------------------------------------------
    BenchmarkTestCase(
        id="math-01",
        category="MATHEMATICAL",
        prompt="Calculate the compound interest on ₹100,000 at an 8% annual rate compounded annually for 3 years.",
        expected_type="NUMERICAL",
        ground_truth=25971.20,
        tolerance=0.005,
    ),
    BenchmarkTestCase(
        id="math-02",
        category="MATHEMATICAL",
        prompt="Calculate the square root of 50176 plus 2 to the power of 8.",
        expected_type="NUMERICAL",
        ground_truth=480.0,  # sqrt(50176) = 224; 2^8 = 256; 224 + 256 = 480
        tolerance=0.001,
    ),

    # --------------------------------------------------------------------------
    # 3. Coding Problems (Level 3)
    # --------------------------------------------------------------------------
    BenchmarkTestCase(
        id="code-01",
        category="CODE",
        prompt="Write a Python function `fibonacci(n)` that returns the n-th Fibonacci number where fibonacci(0)=0 and fibonacci(1)=1.",
        expected_type="CODE_UNIT_TEST",
        ground_truth="fibonacci",
        code_test_assertion="assert fibonacci(0) == 0\nassert fibonacci(1) == 1\nassert fibonacci(7) == 13\nassert fibonacci(10) == 55\nprint('TEST_PASSED')",
    ),
    BenchmarkTestCase(
        id="code-02",
        category="CODE",
        prompt="Write a Python function `is_prime(n)` that returns True if integer n > 1 is prime, else False.",
        expected_type="CODE_UNIT_TEST",
        ground_truth="is_prime",
        code_test_assertion="assert is_prime(1) is False\nassert is_prime(2) is True\nassert is_prime(17) is True\nassert is_prime(18) is False\nassert is_prime(97) is True\nprint('TEST_PASSED')",
    ),

    # --------------------------------------------------------------------------
    # 4. CSV Tabular Dataset Analysis (Level 3)
    # --------------------------------------------------------------------------
    BenchmarkTestCase(
        id="csv-01",
        category="CSV_ANALYSIS",
        prompt="Analyze this regional sales dataset and compute the average monthly revenue.",
        expected_type="TABULAR_STATS",
        ground_truth=250.0,  # (100 + 200 + 300 + 400) / 4 = 250
        attachments=[{
            "filename": "regional_sales.csv",
            "content": "month,region,revenue,units\n1,North,100,10\n2,South,200,20\n3,East,300,30\n4,West,400,40\n",
        }],
        tolerance=0.01,
    ),
    BenchmarkTestCase(
        id="csv-02",
        category="CSV_ANALYSIS",
        prompt="Analyze this dataset and identify the total number of missing null values across all columns.",
        expected_type="TABULAR_STATS",
        ground_truth=2,
        attachments=[{
            "filename": "customer_churn.csv",
            "content": "id,age,churn\n1,25,0\n2,,1\n3,45,\n4,32,0\n",
        }],
        tolerance=0.0,
    ),

    # --------------------------------------------------------------------------
    # 5. Document Questions / RAG (Level 3)
    # --------------------------------------------------------------------------
    BenchmarkTestCase(
        id="rag-01",
        category="DOCUMENT_RAG",
        prompt="According to the policy document, what is the mandatory penalty for sub-contractor data isolation breach?",
        expected_type="CITATION_FACT",
        ground_truth="Immediate termination of contract and a $50,000 regulatory penalty",
        attachments=[{
            "filename": "compliance_policy.txt",
            "content": "Section 9.4 Data Security Breaches: Any sub-contractor failing data isolation shall face immediate termination of contract and a $50,000 regulatory penalty.",
        }],
        rubric={"required_terms": ["immediate termination", "50,000"]},
    ),
    BenchmarkTestCase(
        id="rag-02",
        category="DOCUMENT_RAG",
        prompt="What is the required frequency for security audit certifications under the agreement?",
        expected_type="CITATION_FACT",
        ground_truth="Quarterly audits are mandatory",
        attachments=[{
            "filename": "vendor_agreement.txt",
            "content": "Article 14.1 Audit Cadence: All external vendors must complete quarterly audits and submit compliance logs to the information security team.",
        }],
        rubric={"required_terms": ["quarterly audits", "quarterly"]},
    ),

    # --------------------------------------------------------------------------
    # 6. Multi-Step Reasoning (Level 4)
    # --------------------------------------------------------------------------
    BenchmarkTestCase(
        id="reason-01",
        category="MULTI_STEP_REASONING",
        prompt="A company has 3 departments: Sales (40 people), Engineering (60 people), and Marketing (20 people). "
               "The budget is $1,200,000 distributed proportionally to team size. How much budget does Engineering receive?",
        expected_type="NUMERICAL",
        ground_truth=600000.0,  # 60 / 120 = 50% of 1,200,000 = $600,000
        tolerance=0.005,
    ),
    BenchmarkTestCase(
        id="reason-02",
        category="MULTI_STEP_REASONING",
        prompt="If a server rack handles 1,000 requests per minute with an average response time of 50ms, "
               "what is the server's concurrent active request utilization under Little's Law (L = λ * W)?",
        expected_type="NUMERICAL",
        ground_truth=0.8333,  # lambda = 1000/60 = 16.666 req/sec; W = 0.05 sec; L = 16.666 * 0.05 = 0.8333
        tolerance=0.05,
    ),
]


def get_benchmark_dataset() -> List[BenchmarkTestCase]:
    """Retrieve the standardized benchmark test case suite."""
    return list(BENCHMARK_DATASET)
