#include "bloodframe.h"
#include <assert.h>
int main(void) {
    int32_t v[] = {3, -1, 4};
    uint32_t k[] = {0, 0, 1}, ids[3];
    uint8_t valid[] = {1, 0, 1};
    int64_t out[8];
    assert(bf_select(v, 3, valid, 3, 0, 4, ids, 3) == 2);
    assert(bf_group(k, 3, v, 3, ids, 2, 2, out, 8) == 2);
    assert(out[1] == 3 && out[5] == 4);
    assert(bf_window(v, 3, valid, 3, 3, out, 6) == 3);
    assert(out[4] == 7 && out[5] == 2);
    int32_t picked[2];
    uint8_t flags[2];
    assert(bf_gather(v,3,valid,3,ids,2,picked,2,flags,2)==2);
    assert(picked[0]==3 && picked[1]==4 && flags[0] && flags[1]);
    assert(bf_profile(v,3,valid,3,out,5)==1 && out[1]==1 && out[3]==3);
    uint32_t sorted[6];
    assert(bf_order(v,3,valid,3,1,0,sorted,6)==3);
    assert(sorted[0]==2 && sorted[1]==0 && sorted[2]==1);
    int32_t scratch[17], pairs[6];
    assert(bf_join(v,3,valid,3,v,3,valid,3,1,scratch,17,pairs,6)==3);
    assert(pairs[1]==0 && pairs[3]==-1 && pairs[5]==2);
    uint8_t csv[]={34,120,34,10}, ops[4];
    assert(bf_csv_step(csv,4,0,ops,4)==0 && ops[1]==1 && ops[3]==3);
    uint32_t selected[6];
    assert(bf_unique(v,3,valid,3,1,selected,6)==3);
    assert(bf_required(valid,3,3,selected,3)==2 && selected[1]==2);
    uint32_t quality[6];
    assert(bf_quality(k,3,v,3,valid,3,2,quality,6)==2);
    assert(quality[0]==2 && quality[1]==1 && quality[4]==0);
    uint8_t packed[]={97,0,98,0}, csv_out[7];
    assert(bf_write(packed,4,2,9,csv_out,7)==7 && csv_out[3]==9);
    uint32_t state[5];
    assert(bf_group_window(k,3,v,3,valid,3,2,2,state,5,out,6)==3);
    assert(out[2]==3 && out[3]==1 && out[4]==4);
    uint32_t best[7];
    assert(bf_group_topk(k,3,v,3,NULL,0,valid,3,2,1,best,7)==2);
    assert(best[0]==0 && best[1]==1 && best[2]==2 && best[3]==0 && best[4]==2);
    int32_t sparse_keys[]={-10,250000,-10};
    uint32_t index_data[10];
    assert(bf_group_index(sparse_keys,3,NULL,0,index_data,10)==2);
    assert(index_data[0]==0 && index_data[1]==2 && index_data[2]==1);
    assert(index_data[6]==0 && index_data[7]==2 && index_data[8]==3);
    return 0;
}
