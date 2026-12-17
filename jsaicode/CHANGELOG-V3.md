# V3.1

Initial modular training dataset foundation: 8 reference scenarios; existing QA engine unchanged. Branch CI tests and packages without production deployment.

## V3.2

Dataset-backed routing with exact and canonical matches, negative guard and small routing smoke benchmark. No fuzzy write actions.

# V3.3
Hybrid ranking and conservative routing; eight diagnostic typo cases. No new training records. CI pending.

## V3.4

Reuse existing logic AST. Explicit exception wins even if primary predicate is unknown; unknown never implies ELSE. Flag conflicting explicit assignments for identical predicates in same operation. Add 18 reference fixtures and regression assertions; not approved user knowledge. CI pending.
