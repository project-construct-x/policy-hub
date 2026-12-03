package org.constructx.policyhub.policies.domain;

/**
 * Supported policy constraint types.
 *
 * <p>The values mirror the policy constraint contract used by the frontend
 * and are mapped to their corresponding ODRL representation in the backend.</p>
 *
 * <p>See the Construct-X policy frontend constraint model and the
 * Catena-X policy/ODRL specification used by this project.</p>
 */
public enum ConstraintType {

    /**
     * Restricts access or usage to a defined start and end date.
     */
    DATE_RANGE,

    /**
     * Restricts access or usage to the listed participants, identified by
     * their did:web identifiers.
     */
    PARTICIPANT_DID,

    /**
     * Restricts the shared data to the listed parts of a dataset (fields,
     * attributes, submodels or records). Unlike the other types it is not a
     * condition on the consumer and therefore always applies, also with OR.
     */
    DATA_SUBSET,

    /**
     * Restricts access or usage to consumers whose verifiable credentials
     * satisfy all listed rules (attribute-based access control, evaluated by
     * the ABAC extension of the Construct-X connector).
     */
    CREDENTIAL_ATTRIBUTE,

    /**
     * Restricts access or usage to members of at least one of the listed
     * projects, checked against the project credential (one per project).
     */
    PROJECT_MEMBERSHIP,

    /**
     * Restricts access or usage to consumers holding a role in a project.
     * Each assignment binds one role to one project; several assignments are
     * combined with OR.
     */
    PROJECT_ROLE
}