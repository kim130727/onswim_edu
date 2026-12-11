from pathlib import Path
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from modu_math_web.learning.models import (
    Attempt,
    Mastery,
    Problem,
    ProblemPublication,
    answer_matches,
)


class AnswerMatchingTests(TestCase):
    def test_accepts_answer_value_and_choice_id(self):
        answer = {
            "value": "60 × 4",
            "choices": [
                {"id": "choice.1", "text": "6 × 4"},
                {"id": "choice.2", "text": "60 × 4"},
            ],
            "answer_key": [{"id": "choice.2", "value": "60 × 4"}],
        }
        self.assertTrue(answer_matches(answer, " 60 × 4 "))
        self.assertTrue(answer_matches(answer, {"choice_id": "choice.2"}))
        self.assertFalse(answer_matches(answer, "choice.1"))

    def test_accepts_ordered_multi_part_answers(self):
        self.assertTrue(
            answer_matches(
                {"value": "나 물병, 나 물병", "answer_key": ["나 물병", "나 물병"]},
                ["나 물병", "나 물병"],
            )
        )

    def test_unordered_canvas_answers_count_repeats_and_keep_normalization(self):
        answer = {
            "answer_key": [{"value": "1 / 2"}, {"value": "7"}, {"value": "7"}],
            "presentation": {"review": {"mode": "canvas_slots", "accept_any_order": True}},
        }
        self.assertTrue(answer_matches(answer, ["7", "1/2", "７"]))
        self.assertFalse(answer_matches(answer, ["7", "1/2", "1/2"]))
        self.assertFalse(answer_matches(answer, ["7", "1/2"]))
        self.assertFalse(answer_matches(answer, ["7", "1/2", "7", "7"]))
        answer["presentation"]["review"]["accept_any_order"] = False
        self.assertFalse(answer_matches(answer, ["7", "1/2", "7"]))
        self.assertTrue(answer_matches(answer, ["1/2", "7", "7"]))

    def test_choice_identity_survives_duplicate_display_text(self):
        choices = [
            {"id": "slot.choice.copy4", "text": "Same", "label": "1"},
            {"id": "choice.review.unique", "text": "Same", "label": "2"},
            {"id": "choice.review.third", "text": "Different", "label": "3"},
        ]
        key = {"id": "slot.choice.copy4", "value": "Same"}
        answer = {"choices": choices, "answer_key": [key], "value": "Same"}
        self.assertTrue(answer_matches(answer, key["id"]))
        self.assertTrue(answer_matches(answer, {"choice_id": key["id"]}))
        self.assertTrue(answer_matches(answer, 1))
        self.assertFalse(answer_matches(answer, choices[1]["id"]))
        self.assertFalse(answer_matches(answer, "Same"))

        choices[0]["slot_id"] = "slot.authored.for.same"
        answer["answer_key"] = [{"slot_id": choices[0]["slot_id"], "value": "Same"}]
        self.assertTrue(answer_matches(answer, key["id"]))
        self.assertFalse(answer_matches(answer, choices[1]["id"]))

        answer["target"] = {"type": "multiple_choice_set"}
        answer["answer_key"].append({"id": choices[2]["id"], "value": "Different"})
        self.assertTrue(answer_matches(answer, [choices[2]["id"], key["id"]]))
        self.assertFalse(answer_matches(answer, [choices[2]["id"], choices[1]["id"]]))
        self.assertFalse(answer_matches(answer, [key["id"], key["id"]]))


class LearningApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.problem = Problem.objects.create(
            problem_id="sample-1",
            language="ko",
            grade=3,
            problem_type="choice",
            concepts=["곱셈", "수와 연산"],
            skills=["place_value"],
            answer={"value": 2, "answer_key": []},
            semantic_data={"problem_id": "sample-1", "answer": {"value": 2}},
        )
        ProblemPublication.objects.create(
            problem=self.problem, status="published", visibility="public"
        )

    def _authenticate(self):
        response = self.client.post(
            "/api/v1/auth/register/",
            {
                "username": "student",
                "email": "student@example.com",
                "password": "strong-pass-123",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {response.data['token']}")

    def test_public_problem_list_and_detail(self):
        response = self.client.get("/api/v1/problems/?language=ko&grade=3")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(response.data["results"][0]["title"], "sample-1")
        self.assertEqual(response.data["results"][0]["path"], "examples/problems/ko")
        detail = self.client.get(f"/api/v1/problems/{self.problem.pk}/")
        self.assertEqual(detail.data["semantic_data"]["problem_id"], "sample-1")

    def test_problem_path_and_assets_use_catalog_day_directory(self):
        with TemporaryDirectory() as directory:
            root = Path(directory)
            day = root / "ko" / "day_01"
            day.mkdir(parents=True)
            (day / "diagram.png").write_bytes(b"image fixture")
            self.problem.renderer_data = {
                "elements": [{"type": "image", "attributes": {"href": "diagram.png"}}]
            }
            self.problem.catalog_data = {
                "path": "examples/problems/ko/day_01",
                "filePrefix": "sample-1",
            }
            self.problem.save(update_fields=["catalog_data", "renderer_data"])

            with override_settings(PROBLEMS_ROOT=root):
                response = self.client.get("/api/v1/problems/?language=ko&grade=3")
                self.assertEqual(
                    response.data["results"][0]["path"],
                    "examples/problems/ko/day_01",
                )
                asset = self.client.get(
                    f"/api/v1/problems/{self.problem.pk}/asset/",
                    {"filename": "diagram.png"},
                )
                self.assertEqual(asset.status_code, 200)
                self.assertEqual(b"".join(asset.streaming_content), b"image fixture")

    def test_attempt_is_graded_by_server_and_updates_mastery(self):
        self._authenticate()
        response = self.client.post(
            "/api/v1/attempts/",
            {
                "problem": self.problem.pk,
                "submitted_answer": 2,
                "is_correct": False,
                "elapsed_ms": 1250,
                "hint_count": 1,
                "retry_count": 0,
                "events": [{"type": "answer_submitted", "at_ms": 1250}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        self.assertTrue(response.data["is_correct"])
        self.assertEqual(Attempt.objects.count(), 1)
        self.assertEqual(Mastery.objects.count(), 2)
        self.assertTrue(all(item.score == 1.0 for item in Mastery.objects.all()))

        response = self.client.post(
            "/api/v1/attempts/",
            {"problem": self.problem.pk, "submitted_answer": 1},
            format="json",
        )
        self.assertFalse(response.data["is_correct"])
        mastery = Mastery.objects.get(concept="곱셈")
        self.assertEqual(
            (mastery.attempt_count, mastery.correct_count, mastery.score), (2, 1, 0.5)
        )

    def test_problem_id_submission_uses_requested_language(self):
        translated = Problem.objects.create(
            problem_id="sample-1",
            language="uk",
            grade=3,
            answer={"value": "english-answer"},
        )
        ProblemPublication.objects.create(
            problem=translated, status="published", visibility="public"
        )
        self._authenticate()
        response = self.client.post(
            "/api/v1/attempts/",
            {
                "problem_id": "sample-1",
                "problem_language": "uk",
                "submitted_answer": "english-answer",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        attempt = Attempt.objects.get(pk=response.data["id"])
        self.assertEqual(response.data["problem_id"], "sample-1")
        self.assertEqual(response.data["language"], "uk")
        self.assertEqual(attempt.problem.language, "uk")
        self.assertTrue(attempt.is_correct)

    def test_login_returns_a_token(self):
        get_user_model().objects.create_user("existing", password="strong-pass-123")
        response = self.client.post(
            "/api/v1/auth/login/",
            {"username": "existing", "password": "strong-pass-123"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["token"])

    def test_attempts_require_authentication(self):
        response = self.client.get("/api/v1/attempts/")
        self.assertEqual(response.status_code, 401)

    def test_users_cannot_read_each_others_attempts_or_mastery(self):
        owner = get_user_model().objects.create_user(
            "owner", password="strong-pass-123"
        )
        Attempt.objects.create(user=owner, problem=self.problem, submitted_answer=2)
        self._authenticate()
        self.assertEqual(self.client.get("/api/v1/attempts/").data["count"], 0)
        self.assertEqual(self.client.get("/api/v1/masteries/").data["count"], 0)


class SyncProblemsTests(TestCase):
    @override_settings(PROBLEMS_ROOT=None)
    def test_sync_imports_existing_contracts_without_modifying_them(self):
        from django.conf import settings

        root = settings.BASE_DIR / "tests" / "fixtures" / "problems"
        catalog_path = settings.BASE_DIR / "locales" / "uk" / "S3_elem_3_008631.json"
        source_path = root / "ko" / (catalog_path.stem + ".dsl.py")
        if not source_path.is_file():
            source_path = next((root / "ko").rglob(catalog_path.stem + ".dsl.py"))
        before = source_path.read_bytes(), catalog_path.read_bytes()
        call_command("sync_problems", root=root, no_problem_bank=True, verbosity=0)
        from modu_math_web.editor.services.content_store import (
            list_content,
            read_content,
        )

        expected = {
            (
                paths.artifact_base,
                paths.dsl_path.relative_to(root).parts[0],
            )
            for paths in list_content(root)
        }
        self.assertEqual(
            set(Problem.objects.values_list("problem_id", "language")), expected
        )
        self.assertEqual((source_path.read_bytes(), catalog_path.read_bytes()), before)
        imported = Problem.objects.get(problem_id=catalog_path.stem, language="ko")
        self.assertEqual(imported.semantic_data["problem_id"], imported.problem_id)
        self.assertEqual(imported.catalog_data["id"], imported.problem_id)
        self.assertTrue(imported.answer)
