package com.pulkit.tap2print.receipts;

import lombok.RequiredArgsConstructor;
import org.springframework.data.mongodb.core.FindAndModifyOptions;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Service;

import java.util.Locale;

@Service
@RequiredArgsConstructor
public class ReceiptNumberService {

    private final MongoTemplate mongoTemplate;

    public String next(String shopId) {
        Query query = Query.query(Criteria.where("_id").is(shopId));
        Update update = new Update().inc("seq", 1);
        ReceiptCounter counter = mongoTemplate.findAndModify(query, update,
                FindAndModifyOptions.options().upsert(true).returnNew(true),
                ReceiptCounter.class);
        long seq = counter == null ? 1 : counter.getSeq();
        return String.format(Locale.ROOT, "R-%06d", seq);
    }
}
