from build import reconcile
import unittest

class TestPublicationMap(unittest.TestCase):
    def test_change(self):
        row = dict(problem_id='a', revision='v1', grade='3')
        old = [row, dict(row,problem_id='b'),dict(row,problem_id='inactive')]
        current = [row,dict(row,problem_id='b',revision='v2'),dict(row,problem_id='new')]
        matched,pending = reconcile(old, current)
        self.assertEqual(matched,[row])
        self.assertEqual([r['problem_id'] for r in pending],['b','new'])
        self.assertEqual(reconcile(current,current),(current,[]))

    def test_duplicate(self):
        row = dict(problem_id='a',revision='v1',grade='3')
        with self.assertRaises(ValueError):
            reconcile([row,row],[row])
        with self.assertRaises(ValueError):
            reconcile([row],[row,row])

if __name__=='__main__':
    unittest.main()
