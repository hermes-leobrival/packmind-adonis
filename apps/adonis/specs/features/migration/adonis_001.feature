Feature: Freeze the legacy OSS API contract
  The Adonis migration must preserve observable behavior instead of
  translating NestJS controllers by resemblance.

  Scenario: Generate the canonical route manifest
    Given the legacy API source is pinned to commit a57245578772861ba39c371415e7c74dd2148ecb
    When the route contract fixtures are generated
    Then the manifest contains exactly 144 handlers
    And the manifest contains exactly 155 unique concrete routes
    And every route is assigned to one migration issue
    And Recipes and Commands aliases reference the same legacy handlers
    And frontend and CLI fixtures resolve the OSS manifest