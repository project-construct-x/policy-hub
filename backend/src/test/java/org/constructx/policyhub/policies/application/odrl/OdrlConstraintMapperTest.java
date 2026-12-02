package org.constructx.policyhub.policies.application.odrl;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.constructx.policyhub.policies.api.dto.odrl.OdrlConstraintResponse;
import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class OdrlConstraintMapperTest {

    private static final ObjectMapper objectMapper = new ObjectMapper();

    private static final String CX_POLICY_NS =
            "https://w3id.org/catenax/2025/9/policy/";

    private static final String MEMBERSHIP =
            "https://w3id.org/constructx/credentials/v0.1/MembershipCredential";

    private static final String SITE_ACCESS =
            "https://example.com/credentials/SiteAccessCredential";

    @Test
    void mapDateRange_mapsStartAndEndDateConstraints() throws Exception {
        JsonNode constraint = createConstraint(
                "DATE_RANGE",
                """
                "startDate": "2027-01-01",
                "endDate": "2027-06-30"
                """
        );

        JsonNode expectedStartDate = createExpected(
                "DataUsageStartDate",
                "odrl:gteq",
                "\"2027-01-01\""
        );

        JsonNode expectedEndDate = createExpected(
                "DataUsageEndDate",
                "odrl:lteq",
                "\"2027-06-30\""
        );

        List<OdrlConstraintResponse> results =
                OdrlConstraintMapper.constraintToOdrl(constraint);

        assertEquals(2, results.size());

        JsonNode actualStartDate =
                objectMapper.valueToTree(results.get(0));

        JsonNode actualEndDate =
                objectMapper.valueToTree(results.get(1));

        assertEquals(expectedStartDate, actualStartDate);
        assertEquals(expectedEndDate, actualEndDate);
    }

    @Test
    void mapParticipantDid_mapsDidsToCommaSeparatedConnectorConstraint()
            throws Exception {
        JsonNode constraint = createConstraint(
                "PARTICIPANT_DID",
                """
                "dids": ["did:web:a.example", "did:web:b.example"]
                """
        );

        JsonNode expected = createExpectedWithLeftOperand(
                "edc:connector",
                "odrl:eq",
                "\"did:web:a.example,did:web:b.example\""
        );

        assertSingleMapping(constraint, expected);
    }

    @Test
    void mapParticipantDid_withSingleDid_hasNoTrailingComma()
            throws Exception {
        JsonNode constraint = createConstraint(
                "PARTICIPANT_DID",
                """
                "dids": ["did:web:a.example"]
                """
        );

        JsonNode expected = createExpectedWithLeftOperand(
                "edc:connector",
                "odrl:eq",
                "\"did:web:a.example\""
        );

        assertSingleMapping(constraint, expected);
    }

    @Test
    void mapParticipantDid_withThreeDids_keepsOrder() throws Exception {
        JsonNode constraint = createConstraint(
                "PARTICIPANT_DID",
                """
                "dids": ["did:web:c.example", "did:web:a.example", "did:web:b.example"]
                """
        );

        JsonNode expected = createExpectedWithLeftOperand(
                "edc:connector",
                "odrl:eq",
                "\"did:web:c.example,did:web:a.example,did:web:b.example\""
        );

        assertSingleMapping(constraint, expected);
    }

    @Test
    void mapDataSubset_mapsSelectorsToIsAnyOfWithJsonArray() throws Exception {
        JsonNode constraint = createConstraint(
                "DATA_SUBSET",
                """
                "selectors": ["field:materialName", "submodel:urn:samm:com.example.material:1.0.0#Material"]
                """
        );

        JsonNode expected = createExpectedWithLeftOperand(
                "https://w3id.org/construct-x/policy/DataSubset",
                "odrl:isAnyOf",
                "[\"field:materialName\", \"submodel:urn:samm:com.example.material:1.0.0#Material\"]"
        );

        assertSingleMapping(constraint, expected);
    }

    @Test
    void mapCredentialAttribute_mapsEachRuleToAbacConstraint() throws Exception {
        JsonNode constraint = createConstraint(
                "CREDENTIAL_ATTRIBUTE",
                """
                "rules": [
                  { "credentialType": "https://w3id.org/constructx/credentials/v0.1/MembershipCredential", "attributePath": "isMember",
                    "operator": "eq", "value": "true", "values": ["ignored"] },
                  { "credentialType": "https://example.com/credentials/SiteAccessCredential", "attributePath": "site.accessLevel",
                    "operator": "gteq", "value": "4", "values": [] },
                  { "credentialType": "https://example.com/credentials/SiteAccessCredential", "attributePath": "roles",
                    "operator": "isNoneOf", "value": "ignored", "values": ["Gast", "Site Visitor"] }
                ]
                """
        );

        List<OdrlConstraintResponse> results =
                OdrlConstraintMapper.constraintToOdrl(constraint);

        assertEquals(3, results.size());
        assertEquals(
                createExpectedWithLeftOperand(
                        MEMBERSHIP + ".credentialSubject.isMember",
                        "odrl:eq",
                        "\"true\""
                ),
                objectMapper.valueToTree(results.get(0))
        );
        assertEquals(
                createExpectedWithLeftOperand(
                        SITE_ACCESS + ".credentialSubject.site.accessLevel",
                        "odrl:gteq",
                        "\"4\""
                ),
                objectMapper.valueToTree(results.get(1))
        );
        // A value list is a JSON string, not an array: that is what the ABAC extension evaluates.
        assertEquals(
                createExpectedWithLeftOperand(
                        SITE_ACCESS + ".credentialSubject.roles",
                        "odrl:isNoneOf",
                        "\"[\\\"Gast\\\",\\\"Site Visitor\\\"]\""
                ),
                objectMapper.valueToTree(results.get(2))
        );
    }

    @Test
    void mapProjectMembership_mapsProjectIdsToIsAnyOfStringList() throws Exception {
        JsonNode constraint = createConstraint(
                "PROJECT_MEMBERSHIP",
                """
                "credentialType": "https://w3id.org/construct-x/vc/project-credential/ProjectMembership",
                "projectIds": ["P1", "1223523525326534636"]
                """
        );

        JsonNode expected = createExpectedWithLeftOperand(
                "https://w3id.org/construct-x/vc/project-credential/ProjectMembership.credentialSubject.projectID",
                "odrl:isAnyOf",
                "\"[\\\"P1\\\",\\\"1223523525326534636\\\"]\""
        );

        assertSingleMapping(constraint, expected);
    }

    @Test
    void mapProjectRole_withOneAssignment_mapsProjectIdAndRole() throws Exception {
        JsonNode constraint = createConstraint(
                "PROJECT_ROLE",
                """
                "credentialType": "https://w3id.org/construct-x/vc/project-credential/ProjectMembership",
                "assignments": [{ "projectId": "P1", "role": "Fachplaner" }]
                """
        );

        List<OdrlConstraintResponse> results = OdrlConstraintMapper.constraintToOdrl(constraint);

        assertEquals(2, results.size());
        assertEquals(
                createExpectedWithLeftOperand(
                        "https://w3id.org/construct-x/vc/project-credential/ProjectMembership.credentialSubject.projectID", "odrl:eq", "\"P1\""
                ),
                objectMapper.valueToTree(results.get(0))
        );
        assertEquals(
                createExpectedWithLeftOperand(
                        "https://w3id.org/construct-x/vc/project-credential/ProjectMembership.credentialSubject.roles",
                        "odrl:isAnyOf",
                        "\"[\\\"Fachplaner\\\"]\""
                ),
                objectMapper.valueToTree(results.get(1))
        );
    }

    @Test
    void mapProjectRole_withSeveralAssignments_mapsToOrOfAnds() throws Exception {
        JsonNode constraint = createConstraint(
                "PROJECT_ROLE",
                """
                "credentialType": "https://w3id.org/construct-x/vc/project-credential/ProjectMembership",
                "assignments": [
                  { "projectId": "P1", "role": "Fachplaner" },
                  { "projectId": "P2", "role": "Auftraggeber" }
                ]
                """
        );

        List<OdrlConstraintResponse> results = OdrlConstraintMapper.constraintToOdrl(constraint);

        assertEquals(1, results.size());
        JsonNode or = objectMapper.valueToTree(results.get(0)).path("odrl:or");
        assertEquals(2, or.size());
        assertEquals("P2", or.get(1).path("odrl:and").get(0).path("odrl:rightOperand").asText());
        assertEquals(
                "[\"Auftraggeber\"]",
                or.get(1).path("odrl:and").get(1).path("odrl:rightOperand").asText()
        );
    }

    @Test
    void mapCredentialAttribute_writesNumericValueListAsNumbersLikeReferencePolicy()
            throws Exception {
        JsonNode constraint = createConstraint(
                "CREDENTIAL_ATTRIBUTE",
                """
                "rules": [
                  { "credentialType": "%s", "attributePath": "workpackages",
                    "operator": "isAnyOf", "value": "", "values": ["7", "8"] }
                ]
                """.formatted(MEMBERSHIP)
        );

        JsonNode expected = createExpectedWithLeftOperand(
                MEMBERSHIP + ".credentialSubject.workpackages",
                "odrl:isAnyOf",
                "\"[7,8]\""
        );

        assertSingleMapping(constraint, expected);
    }

    @Test
    void alwaysApplies_isTrueOnlyForDataSubset() throws Exception {
        assertTrue(OdrlConstraintMapper.alwaysApplies(
                createConstraint("DATA_SUBSET", "\"selectors\": [\"field:materialName\"]")
        ));
        assertFalse(OdrlConstraintMapper.alwaysApplies(
                createConstraint("PARTICIPANT_DID", "\"dids\": [\"did:web:a.example\"]")
        ));
    }

    @Test
    void constraintToOdrl_withUnknownType_throwsUnsupportedConstraint() throws Exception {
        JsonNode constraint = createConstraint("GIBTS_NICHT", "\"value\": \"x\"");

        UnsupportedConstraintException ex = assertThrows(
                UnsupportedConstraintException.class,
                () -> OdrlConstraintMapper.constraintToOdrl(constraint)
        );

        assertTrue(ex.getMessage().contains("'GIBTS_NICHT'"));
    }

    @Test
    void constraintToOdrl_withMissingType_throwsUnsupportedConstraint() throws Exception {
        JsonNode constraint = objectMapper.readTree("""
                { "value": "active" }
                """);

        UnsupportedConstraintException ex = assertThrows(
                UnsupportedConstraintException.class,
                () -> OdrlConstraintMapper.constraintToOdrl(constraint)
        );

        assertTrue(ex.getMessage().contains("without type"));
    }

    private JsonNode createConstraint(
            String type,
            String fields
    ) throws Exception {
        return objectMapper.readTree("""
                {
                    "dummy": "test",
                    "type": "%s",
                    %s
                }
                """.formatted(type, fields));
    }

    private JsonNode createExpected(
            String leftOperandValue,
            String operatorValue,
            String rightOperandJsonValue
    ) throws Exception {
        return createExpectedWithLeftOperand(
                CX_POLICY_NS + leftOperandValue,
                operatorValue,
                rightOperandJsonValue
        );
    }

    private JsonNode createExpectedWithLeftOperand(
            String leftOperand,
            String operatorValue,
            String rightOperandJsonValue
    ) throws Exception {
        return objectMapper.readTree("""
                {
                    "odrl:leftOperand": {
                        "@id": "%s"
                    },
                    "odrl:operator": {
                        "@id": "%s"
                    },
                    "odrl:rightOperand": %s
                }
                """.formatted(
                leftOperand,
                operatorValue,
                rightOperandJsonValue
        ));
    }

    private void assertSingleMapping(
            JsonNode constraint,
            JsonNode expected
    ) {
        List<OdrlConstraintResponse> results =
                OdrlConstraintMapper.constraintToOdrl(constraint);

        assertEquals(1, results.size());

        JsonNode actual =
                objectMapper.valueToTree(results.getFirst());

        assertEquals(expected, actual);
    }
}