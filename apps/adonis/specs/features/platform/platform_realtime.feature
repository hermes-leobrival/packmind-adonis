Feature: Platform health compatibility
  Scenario: Report the API process as healthy
    Given the Adonis API process is running
    When a client requests GET /api/v0/healthcheck
    Then the response status is 200
    And the body status is "ok"
    And the body service is "packmind-api"
    And the body timestamp is an ISO 8601 date
