Feature: Generated authentication shell remains inactive
  The Hypermedia kit ships example authentication handlers that are not
  compatible with Packmind identity, organization, or rate-limit contracts.

  Scenario Outline: Reject access before the Identity capability is migrated
    Given the Adonis migration runtime is running
    When a caller sends <method> <path>
    Then the response status is 404
    And no user or session is created

    Examples:
      | method | path    |
      | GET    | /login  |
      | POST   | /login  |
      | GET    | /signup |
      | POST   | /signup |
      | POST   | /logout |